#!/usr/bin/env python3
"""Copies the seeded database of the local stack to the Supabase project of the sandbox.

  sandbox_db.py   it asks for the address of the project and its password, which are not kept anywhere

The schema is not in this repository, so the copy leaves from this Mac. The helpers of the seed stay
here: with them anybody inside the database could make up a signature. The roles of Supabase's own
API lose their way in, and the application gets a password that is made here and goes to the clipboard.
A later load can leave that password as it is, and then Render needs no change.
"""
import base64
import getpass
import hashlib
import hmac
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import time
import typing
import urllib.parse

import stack
from stack import StackError, say

APPLICATION = "libox_api"
SUPABASE_API_ROLES = ("anon", "authenticated", "service_role")
MARK = "Libox, entorno de pruebas"
HALF_WAY = MARK + ", a medio cargar"
REPLACE = "reemplazar"
GUIDE = "docs/equipo/entorno-de-pruebas.md"
ANOTHER_PASSWORD = ("Si no la tienes, pulsa «Reset database password» en Connect, junto a la dirección, y copia la dirección otra vez:"
                    " ya lleva la nueva.")
# The pooler takes a while to learn a password, and ten failures in 150 seconds block this Mac.
WAITS = (5, 10, 15, 30)
# For the first look: Supabase says that the first attempt after changing the password is usually refused.
OWNER_WAITS = (5, 15)


class NoEntry(StackError):
    """The project did not let us in, so nothing ran there."""


class Refused(NoEntry):
    """The password is wrong, or right and too new for the pooler."""


class Target(typing.NamedTuple):
    host: str
    port: int
    user: str
    database: str
    password: typing.Optional[str]


# --- the address ------------------------------------------------------------------------

def parse_address(pasted):
    """The address that Supabase shows, with its password or without it."""
    found = re.fullmatch(r"postgres(?:ql)?://([\w.-]+)(?::(.*))?@([\w.-]+):(\d+)/(\w+)(?:\?.*)?", pasted.strip())
    if not found:
        raise StackError("lo pegado no es una dirección de Supabase. Empieza por postgresql:// y está en Connect.")
    user, password, host, port, database = found.groups()
    # From Render there is no other way in: the direct connection is IPv6, and the other mode of the
    # pooler does not keep the prepared statements of the service.
    if not host.endswith(".pooler.supabase.com") or port != "5432" or not user.startswith("postgres."):
        raise StackError("esa dirección no sirve desde Render. En Connect, elige «Session pooler»: usuario postgres.<proyecto> y puerto 5432.")
    # Supabase leaves a gap between brackets for the password, and it has already changed what the gap says.
    if not password or re.fullmatch(r"\[.*\]", password):
        return Target(host, int(port), user, database, None)
    return Target(host, int(port), user, database, urllib.parse.unquote(password))


def as_application(target, password):
    """The pooler knows the project by the name of the user: role.project."""
    _, dot, project = target.user.partition(".")
    return target._replace(user=APPLICATION + dot + project, password=password)


def application_url(target, password):
    entering = as_application(target, password)
    return "postgresql://%s:%s@%s:%d/%s?sslmode=require" % (
        entering.user, urllib.parse.quote(password, safe=""), entering.host, entering.port, entering.database)


def ask():
    print("\n  En Supabase, pulsa Connect, pestaña Direct, elige «Session pooler» y copia la dirección.\n  Lo que pegues aquí no se ve ni se guarda.\n")
    target = parse_address(getpass.getpass("  Dirección: "))
    if target.password is None:
        target = target._replace(password=getpass.getpass("  Contraseña de la base: ").strip())
    if not target.password:
        raise StackError("falta la contraseña de la base. " + ANOTHER_PASSWORD)
    if "://" in target.password:
        raise StackError("como contraseña has pegado otra vez la dirección. Repite la orden y copia la contraseña antes de pegarla.")
    print()
    return target


# --- the database of this Mac -----------------------------------------------------------

def read(local, *command):
    ran = stack.docker("exec", "-u", "postgres", local.container, *command)
    local.must(ran, "la lectura de la base local")
    return ran.stdout


def query(local, sql):
    return read(local, "psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", stack.DATABASE, "-c", sql)


# --- what is sent -----------------------------------------------------------------------

def scram_verifier(password, salt):
    """What PostgreSQL keeps instead of the password, so that it does not cross in a statement that may be logged."""
    salted = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 4096)
    stored = hashlib.sha256(hmac.digest(salted, b"Client Key", "sha256")).digest()
    server = hmac.digest(salted, b"Server Key", "sha256")
    return "SCRAM-SHA-256$4096:%s$%s:%s" % tuple(base64.b64encode(part).decode() for part in (salt, stored, server))


ENTRY = re.compile(r"(?m)^--\n-- (?:Data for )?Name: .*; Type: .*; Schema: .*; Owner: .*\n--\n")


def in_requests(dump, size=400):
    """The dump in statements of that many entries. It has more than four thousand: one by one, each
    would wait for its answer from the other side of the continent, and all at once they need more
    locks than a small server has."""
    if "$libox_dump$" in dump or "$libox_load$" in dump:
        raise StackError("el volcado contiene las marcas con que se envía: hay que cambiarlas en sandbox_db.py.")
    dump = re.sub(r"(?m)^\\(un)?restrict .*\n", "", dump)
    cuts = [0, *(entry.start() for entry in list(ENTRY.finditer(dump))[size::size]), len(dump)]
    return ["DO $libox_load$ BEGIN EXECUTE $libox_dump$\n%s\n$libox_dump$; END $libox_load$;" % dump[a:b] for a, b in zip(cuts, cuts[1:])]


# The definitions come from the seeded database: a role that the schema adds one day comes too.
ROLES = """
SELECT format('DO $r$ BEGIN CREATE ROLE %I %s %s; EXCEPTION WHEN duplicate_object THEN NULL; END $r$;', rolname,
              CASE WHEN rolcanlogin THEN 'LOGIN' ELSE 'NOLOGIN' END, CASE WHEN rolinherit THEN 'INHERIT' ELSE 'NOINHERIT' END)
  FROM pg_roles WHERE starts_with(rolname, 'libox_')
UNION ALL
SELECT format('GRANT %I TO %I;', roleid::regrole, member::regrole) FROM pg_auth_members WHERE starts_with(roleid::regrole::text, 'libox_')
"""

# Not even the owner of a hosted database is a superuser: whoever receives a function needs CREATE meanwhile.
OWNERS = """
SELECT format('GRANT CREATE ON SCHEMA public TO %2$I; ALTER FUNCTION %1$s OWNER TO %2$I; REVOKE CREATE ON SCHEMA public FROM %2$I;',
              oid::regprocedure, proowner::regrole)
  FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND starts_with(proowner::regrole::text, 'libox_')
"""

# In Supabase whatever appears in public is born open to the roles of its API, and some functions run
# with the permissions of their owner. This goes before the copy, so that nothing is open meanwhile.
API_ROLES = ", ".join("'%s'" % role for role in SUPABASE_API_ROLES)
CLOSE = """
REVOKE ALL ON SCHEMA public FROM PUBLIC;
DO $c$ DECLARE r TEXT; BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN (%s) LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA public FROM %%I', r);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %%I', r);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %%I', r);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM %%I', r);
  END LOOP;
  FOR r IN SELECT rolname FROM pg_roles WHERE starts_with(rolname, 'libox_') LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA public TO %%I', r);
  END LOOP;
END $c$;
""" % API_ROLES

STILL_OPEN = """
SELECT string_agg(rolname, ', ') FROM pg_roles
 WHERE rolname IN (%s) AND (has_schema_privilege(rolname, 'public', 'USAGE') OR EXISTS (
       SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v')
          AND has_table_privilege(rolname, oid, 'SELECT, INSERT, UPDATE, DELETE')))
""" % API_ROLES

# «Enable RLS on new tables automatically», an option of the new projects, hides every row from the
# application, and without an error: its roles do not own the tables. And the roles belong to the whole
# project: where ours are already, without our mark, there is another database of Libox that uses them.
STATE = """
SELECT CASE WHEN EXISTS (SELECT FROM pg_event_trigger JOIN pg_proc p ON p.oid = evtfoid
                          WHERE pronamespace = 'public'::regnamespace AND evtenabled <> 'D') THEN 'rls'
            WHEN obj_description('public'::regnamespace, 'pg_namespace') = '%s' THEN 'half'
            WHEN starts_with(obj_description('public'::regnamespace, 'pg_namespace'), '%s') THEN 'ours'
            ELSE coalesce((SELECT 'other: ' || string_agg(name, ', ') FROM (
                     SELECT oid::regclass::text AS name FROM pg_class WHERE relnamespace = 'public'::regnamespace
                     UNION SELECT oid::regprocedure::text FROM pg_proc WHERE pronamespace = 'public'::regnamespace
                     UNION SELECT oid::regtype::text FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typrelid = 0 AND typelem = 0
                     UNION SELECT 'el rol ' || rolname FROM pg_roles WHERE starts_with(rolname, 'libox_')
                     LIMIT 3) AS one), 'empty') END
""" % (HALF_WAY, MARK)

# By batches, for the same reason as the copy: a table takes the locks of its indexes and of whatever points at it.
EMPTY = """
SELECT format('DROP TABLE IF EXISTS %s CASCADE;', string_agg(name, ', '))
  FROM (SELECT oid::regclass::text AS name, (row_number() OVER (ORDER BY oid) - 1) / 25 AS batch FROM pg_class
         WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p') AND NOT relispartition) AS one
 GROUP BY batch \\gexec
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
DROP SCHEMA IF EXISTS local_auth CASCADE;
"""

# The first thing that the service asks for when somebody opens the home page.
PUBLIC_CATALOG = "SET ROLE libox_app; SELECT count(*) FROM read_public_catalog('PE', NULL, NULL, 10);"

# The names are read before the first one goes: some use others, and those go with them.
REMOVE_HELPERS = """
DO $h$ BEGIN
  DROP SCHEMA local_owner CASCADE;
  EXECUTE (SELECT string_agg(format('DROP FUNCTION IF EXISTS %s CASCADE;', oid::regprocedure), ' ')
             FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND starts_with(proname, 'ctx_'));
END $h$;
"""


def script(local, verifier, replaces):
    """What goes to the project. Until its last line, the project says that it is half way."""
    dump = read(local, "pg_dump", "--no-owner", "--no-comments", "--inserts", "--rows-per-insert=500", stack.DATABASE)
    half_way = "COMMENT ON SCHEMA public IS '%s';" % HALF_WAY
    return "\n".join((
        "SET statement_timeout = 0;",
        "SET client_min_messages = warning;",
        "SET createrole_self_grant = 'set, inherit';",
        half_way,
        EMPTY + half_way if replaces else "",
        query(local, ROLES),
        CLOSE,
        *in_requests(dump),
        "SET search_path = public;",
        query(local, OWNERS),
        "ALTER ROLE %s PASSWORD '%s';" % (APPLICATION, verifier) if verifier else "",
        "ALTER ROLE %s SET statement_timeout = '15s';" % APPLICATION,  # the pooler may not pass on the one that the service asks for
        "COMMENT ON SCHEMA public IS '%s, %s';" % (MARK, stack.schema_fingerprint()),
    ))


# --- the other side ---------------------------------------------------------------------

def remote(local, target, sql):
    """Runs it in the project, with the psql of the local container."""
    ran = subprocess.run(
        ["docker", "exec", "-i", "-u", "postgres", "-e", "PGPASSWORD", local.container, "psql", "-X", "-q", "-A", "-t",
         "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=terse", "-d",
         "host=%s port=%d user=%s dbname=%s sslmode=require connect_timeout=20" % (target.host, target.port, target.user, target.database),
         "-f", "-"],
        input=sql, env=dict(os.environ, PGPASSWORD=target.password), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if ran.returncode == 0:
        return ran.stdout
    if "password authentication failed" in ran.stderr:
        refused = "Supabase no acepta la contraseña de %s." % target.user
        if target.user.startswith("postgres"):
            refused += " Es la de la base, no la de tu cuenta. " + ANOTHER_PASSWORD
        raise Refused(refused)
    if "temporarily blocked" in ran.stderr:
        raise NoEntry("Supabase no deja entrar a este Mac durante dos minutos, por demasiados intentos fallidos. Espera y repite la orden.")
    # The rest of the message repeats the statement, which is the whole dump.
    causes = [line for line in ran.stderr.splitlines() if re.search(r"ERROR|FATAL|error:", line)] or ran.stderr.splitlines() or ["nada"]
    kind = NoEntry if ran.returncode == 2 else StackError  # what psql returns when it cannot connect
    raise kind("Supabase respondió: " + causes[0].strip()[:300])


def first_look(local, target):
    for wait in OWNER_WAITS + (None,):
        try:
            return remote(local, target, STATE).strip()
        except Refused:
            if wait is None:
                raise
            say("Supabase no acepta la contraseña, y es normal si es nueva: pruebo otra vez en %d s" % wait)
            time.sleep(wait)


def destination(local, target):
    """What the project has: «empty», «half» if a load was cut, or «ours» if the person agrees to lose it."""
    found = first_look(local, target)
    if found in ("empty", "half"):
        return found
    if found == "rls":
        raise StackError("ese proyecto se creó con «Enable RLS on new tables automatically», y así la aplicación no vería ninguna fila. Crea otro sin esa opción.")
    if found != "ours":
        raise StackError("ese proyecto ya tiene cosas que no puso este guion (%s): no lo toco. Usa uno vacío." % found.partition(": ")[2])
    print("\n  Ese proyecto ya tiene la base de pruebas. Se borra entera, con lo que se haya hecho en ella, y se pone la nueva.")
    if input("  Escribe «%s» para seguir: " % REPLACE).strip().strip("«»").lower() != REPLACE:
        raise StackError("no se tocó nada.")
    return found


def render_has_it():
    print("\n  Si Render ya tiene la conexión, se deja como está y allí no hay que tocar nada.")
    return input("  ¿La tiene? Escribe «sí» o «no»: ").strip().strip("«»").lower() in ("sí", "si")


def check(local, target, password):
    """What matters of the copy: the application gets in and Supabase's own API does not."""
    still_open = remote(local, target, STILL_OPEN).strip()
    if still_open:
        raise StackError("la base se copió, pero estos roles de Supabase todavía llegan a ella: %s. No la uses." % still_open)
    entering = as_application(target, password) if password else target
    for wait in WAITS + (None,):
        try:
            remote(local, entering, PUBLIC_CATALOG)
            # Nobody here knows the password that Render has: without a new one, that part is not tried.
            say(("la aplicación entra" if password else "la base responde") + ", y la API de datos de Supabase no llega a ella")
            return
        except StackError as error:
            if wait is None or not isinstance(error, NoEntry):
                raise StackError("la base se copió, pero la aplicación no entra. %s Mira «Si algo falla» en %s." % (error, GUIDE))
            time.sleep(wait)


def to_clipboard(address):
    subprocess.run(["pbcopy"], input=address, text=True, check=True)


def load(local, target):
    """Leaves the seeded database in the project. Returns the address for the service, or None if the one that it has still serves."""
    found = destination(local, target)
    # A load that was cut may not have got as far as the password.
    password = None if found == "ours" and render_has_it() else secrets.token_urlsafe(32)
    local.must(local.psql("-d", stack.DATABASE, "-c", REMOVE_HELPERS), "la limpieza de las ayudas de la semilla")
    say("copiando la base a Supabase")
    started = time.time()
    try:
        remote(local, target, script(local, password and scram_verifier(password, secrets.token_bytes(16)), found != "empty"))
    except StackError as error:
        raise StackError("la copia se quedó a medias; repite la orden. " + str(error))
    say("copiada en %.0f s; comprobando" % (time.time() - started))
    address = password and application_url(target, password)
    if address:
        to_clipboard(address)  # before the check: whatever it says, the one that Render had no longer serves
    check(local, target, password)
    return address


def main():
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, stack.interrupted)
    local = stack.Stack("sandbox")
    code = 0
    try:
        target = ask()
        local.preflight()
        local.start_database()
        address = load(local, target)
        if address:
            print("\n  Listo. La conexión está en el portapapeles y en ningún otro sitio: si copias otra cosa, se pierde.\n"
                  "  Pégala ya en Render, en LIBOX_DATABASE_URL, y copia después otra cosa para que no se quede ahí.\n")
        else:
            print("\n  Listo. En Render no hay que cambiar nada, si la conexión que tiene es la de este proyecto.\n")
    except (KeyboardInterrupt, EOFError):
        print()
        code = 130
    except (StackError, subprocess.CalledProcessError) as error:
        print("ERROR: %s" % error, file=sys.stderr)
        code = 1
    finally:
        # A second Ctrl-C must not leave the container behind.
        for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(sig, signal.SIG_IGN)
        local.stop()
    return code


if __name__ == "__main__":
    if shutil.which("docker") is None:
        sys.exit("ERROR: no encuentro docker")
    sys.exit(main())
