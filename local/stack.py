#!/usr/bin/env python3
"""Local stack of MVP1: PostgreSQL 17 in Docker, seed, a test sign-in provider, Go API and Next.js.

  stack.py up              everything in the foreground at http://localhost:3000; Ctrl-C removes it
  stack.py e2e [args...]   its own stack on other ports, then Playwright; removes it at the end
  stack.py db -- cmd...    only the database, then cmd with LIBOX_TEST_DATABASE_URL; removes it at the end

The schema is not in this repository. It is read from two folders of this Mac:
LIBOX_MET (the module workbench) and LIBOX_REV12 (the L3 artifacts). LIBOX_ESQUEMA names
the composition inside LIBOX_MET/comun.
"""
import hashlib
import os
import pathlib
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
STATION = pathlib.Path("/Users/diegocotrina/Claude/Cowork/Liboxapp/Cowork station")
MET = pathlib.Path(os.environ.get("LIBOX_MET", STATION / "modulo-en-turno"))
REV12 = pathlib.Path(os.environ.get(
    "LIBOX_REV12", STATION / "LIBOX_LINEA_BASE_INTEGRADA_rev12" / "L3_Artefactos_ejecutables"))
SCHEMA = os.environ.get("LIBOX_ESQUEMA", "esquema_mvp1_o3.sql")
LABEL = "libox.modulo=mvp1"
DATABASE = "mod_esquema"
SWEEP_SECONDS = 10

# name of the container, database port, sign-in provider port, API port, web port
PROFILES = {
    "up": ("libox-mvp1-pg17", 55417, 8090, 8080, 3000),
    "e2e": ("libox-mvp1-e2e-pg17", 55418, 8091, 8081, 3100),
    "db": ("libox-mvp1-test-pg17", 55419, None, None, None),
    "sandbox": ("libox-mvp1-sandbox-pg17", 55420, None, None, None),  # of sandbox_db.py
}


class StackError(Exception):
    pass


def docker(*args):
    return subprocess.run(["docker", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def say(text):
    print("· " + text, flush=True)


def forget_types(root):
    """The route types of earlier builds: tsconfig.json reads them all, and they name pages that may be gone."""
    for build in (".next", ".next-local"):
        for types in ("types", "dev/types"):
            shutil.rmtree(root / build / types, ignore_errors=True)


class Stack:
    def __init__(self, profile):
        self.profile = profile
        self.container, self.db_port, self.auth_port, self.api_port, self.web_port = PROFILES[profile]
        # It lets the API create and delete accounts in the provider. Only the two of this run know it.
        self.service_key = secrets.token_hex(32)
        self.processes = []
        self.container_started = False
        self.sweeper = None

    # --- checks -------------------------------------------------------------------------

    def preflight(self):
        for name, path in (("LIBOX_MET", MET), ("LIBOX_REV12", REV12)):
            if not path.is_dir():
                raise StackError("no existe %s: %s. El esquema no está en el repositorio." % (name, path))
        if not (MET / "comun" / SCHEMA).is_file():
            raise StackError("no existe la composición %s (LIBOX_ESQUEMA)" % (MET / "comun" / SCHEMA))
        if docker("info").returncode != 0:
            raise StackError("Docker no responde: ábrelo y repite la orden.")
        # Before touching anything: the container may belong to a run that is still open. If that run
        # was killed a moment ago, its sweeper needs a few seconds, and another run may get in first.
        deadline = time.time() + SWEEP_SECONDS
        waiting = False
        while True:
            leftover = self.container_pid()  # asked once: a second answer may be of another run
            if is_running(leftover):
                raise StackError("ya hay una ejecución abierta de «%s» (proceso %d): ciérrala y repite la orden." % (self.profile, leftover))
            if leftover is None or time.time() >= deadline:
                break
            if not waiting:
                say("esperando a que se cierre la ejecución anterior")
                waiting = True
            time.sleep(0.5)
        for port in (self.auth_port, self.api_port, self.web_port):
            self.require_free(port)
        if self.remove_container(leftover) is False:
            raise self.name_taken()
        self.require_free(self.db_port)

    @staticmethod
    def require_free(port):
        if port is not None and port_in_use(port):
            raise StackError("el puerto %d está ocupado: ciérralo y repite la orden." % port)

    def container_pid(self):
        """The process that started the existing container."""
        found = docker("inspect", "-f", '{{ index .Config.Labels "libox.pid" }}', self.container)
        return int(found.stdout) if found.returncode == 0 and found.stdout.strip().isdigit() else None

    # --- database -----------------------------------------------------------------------

    def name_taken(self):
        return StackError("otra ejecución de «%s» acaba de empezar: espera a que termine y repite la orden." % self.profile)

    def remove_container(self, owner):
        """Removes the container of that process and its volume. None if there is none, and False if
        the name is now of another run.

        One question gives the id and the owner, and the id is what it removes: the name may change
        hands between two orders."""
        found = docker("inspect", "-f", '{{ .Id }}|{{ index .Config.Labels "libox.modulo" }}|{{ index .Config.Labels "libox.pid" }}',
                       self.container)
        if found.returncode != 0:
            if "no such" in found.stderr.lower():
                return None
            raise StackError("Docker no responde: " + found.stderr.strip()[:200])
        container, module, pid = found.stdout.strip().split("|")
        if module != LABEL.split("=")[1]:
            raise StackError("existe un contenedor %s que no es de este guion: no lo toco." % self.container)
        if pid != str(owner or ""):
            return False
        self.must(docker("rm", "-f", "-v", container), "borrar el contenedor " + self.container)
        return True

    def start_database(self):
        say("base: PostgreSQL 17 en 127.0.0.1:%d" % self.db_port)
        self.start_sweeper()
        self.container_started = True
        run = docker("run", "-d", "--name", self.container, "--label", LABEL, "--label", "libox.pid=%d" % os.getpid(),
                     "-p", "127.0.0.1:%d:5432" % self.db_port, "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
                     "--shm-size", "512m", "-v", "%s:/met:ro" % MET, "-v", "%s:/v20:ro" % REV12,
                     "-v", "%s:/local:ro" % (ROOT / "local"), "postgres:17")
        if run.returncode != 0:
            if "already in use by container" in run.stderr:
                raise self.name_taken()
            raise StackError("no arrancó postgres:17: " + run.stderr.strip()[:300])
        for _ in range(120):
            logs = docker("logs", self.container)
            if "PostgreSQL init process complete" in logs.stdout + logs.stderr and \
                    self.psql("-d", "postgres", "-c", "select 1").returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise StackError("PostgreSQL no quedó listo en 60 s.")
        self.must(docker("exec", "-u", "postgres", self.container, "createdb", DATABASE), "createdb")
        started = time.time()
        self.must(self.psql("-d", DATABASE, "-f", "/met/comun/" + SCHEMA), "la carga del esquema")
        say("esquema %s cargado en %.0f s · huella %s" % (SCHEMA, time.time() - started, schema_fingerprint()))
        fixtures = (ROOT / "local" / "fixtures.json").read_text(encoding="utf-8")
        for seed in ("seed.sql", "seed_market.sql"):
            self.must(self.psql("-d", DATABASE, "-v", "fixtures=" + fixtures, "-f", "/local/" + seed), "la semilla " + seed)
        say("semilla: mercado abierto, un organizador pendiente y las personas ficticias de fixtures.json")

    def psql(self, *args):
        return docker("exec", "-u", "postgres", self.container, "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", *args)

    @staticmethod
    def must(result, what):
        if result.returncode != 0:
            output = (result.stdout or "") + (result.stderr or "")
            raise StackError("falló %s:\n%s" % (what, "\n".join(output.strip().split("\n")[-20:])))

    def database_url(self):
        return "postgres://libox_api@127.0.0.1:%d/%s?sslmode=disable" % (self.db_port, DATABASE)

    # --- processes ----------------------------------------------------------------------

    def start_go(self, name, **settings):
        binary = ROOT / "backend" / "bin" / name
        say("%s: compilando" % name)
        subprocess.run(["go", "build", "-o", str(binary), "./cmd/" + name], cwd=ROOT / "backend", check=True)
        self.spawn([str(binary)], ROOT, dict(
            os.environ, LIBOX_ENV="local", LIBOX_LOCAL_FIXTURES=str(ROOT / "local" / "fixtures.json"), **settings))

    def auth_url(self):
        return "http://127.0.0.1:%d/auth/v1" % self.auth_port

    def start_provider(self):
        self.start_go("localauth", LIBOX_AUTH_ADDR="127.0.0.1:%d" % self.auth_port,
                      LIBOX_AUTH_SERVICE_KEY=self.service_key, LIBOX_DATABASE_URL=self.database_url())
        wait_http(self.auth_url() + "/.well-known/jwks.json", "el proveedor de ensayo", self.processes)

    def start_api(self):
        self.start_go("api", LIBOX_DATABASE_URL=self.database_url(), LIBOX_AUTH_URL=self.auth_url(),
                      LIBOX_AUTH_SERVICE_KEY=self.service_key, LIBOX_API_ADDR="127.0.0.1:%d" % self.api_port)
        wait_http("http://127.0.0.1:%d/healthz" % self.api_port, "la API", self.processes)

    def start_web(self):
        env = dict(os.environ, LIBOX_ENV="local", LIBOX_API_URL="http://127.0.0.1:%d" % self.api_port,
                   NEXT_TELEMETRY_DISABLED="1")
        next_bin = str(ROOT / "node_modules" / ".bin" / "next")
        if not os.path.exists(next_bin):
            raise StackError("faltan las dependencias de Node: ejecuta npm ci.")
        # The compiled web, also for «up»: `next dev` sometimes starts without its fonts and answers 500.
        # Each profile has its folder, so that `make e2e` does not break what `make local` is serving.
        if self.profile == "up":
            env["LIBOX_DIST_DIR"] = ".next-local"
        say("web: compilando")
        forget_types(ROOT)
        build = subprocess.run([next_bin, "build"], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.must(build, "la compilación de la web")
        self.spawn([next_bin, "start", "--hostname", "localhost", "--port", str(self.web_port)], ROOT, env)
        wait_http("http://localhost:%d/organizadores" % self.web_port, "la web", self.processes)

    def spawn(self, command, cwd, env):
        # A session of its own, so that stopping it also stops its children.
        process = subprocess.Popen(command, cwd=cwd, env=env, start_new_session=True)
        self.processes.append(process)
        self.tell_sweeper(process.pid)

    def start_sweeper(self):
        """The preview of the desktop app kills this process without a signal it can catch."""
        self.sweeper = subprocess.Popen([sys.executable, __file__, "_sweep", self.profile, str(os.getpid())],
                                        stdin=subprocess.PIPE, text=True, start_new_session=True)

    def tell_sweeper(self, line):
        if self.sweeper:
            try:
                self.sweeper.stdin.write("%s\n" % line)
                self.sweeper.stdin.flush()
            except OSError:
                print("AVISO: el vigilante ya no está; cierra con Ctrl-C para no dejar nada.", file=sys.stderr)

    def wait(self):
        while all(process.poll() is None for process in self.processes):
            time.sleep(0.5)
        raise StackError("un proceso se paró solo; mira su salida más arriba.")

    def stop(self):
        try:
            for process in reversed(self.processes):
                stop_group(process)
        finally:
            if self.container_started:
                try:
                    if self.remove_container(os.getpid()):
                        say("contenedor y volumen borrados")
                except StackError as error:
                    print("AVISO: puede quedar el contenedor %s: %s" % (self.container, error), file=sys.stderr)
            self.tell_sweeper("done")


def sweep(profile, owner, lines):
    """Reads the children of a run until the run ends. Without a «done», the run was killed: clean up after it."""
    children = []
    for line in lines:
        if line.strip() == "done":
            return
        children.append(int(line))
    for sig in (signal.SIGTERM, signal.SIGKILL):
        for child in children:
            try:
                os.killpg(child, sig)
            except (ProcessLookupError, PermissionError):
                pass
        time.sleep(1)
    try:
        Stack(profile).remove_container(owner)
    except StackError:
        pass  # the terminal may be gone; the next run removes it


def is_running(pid):
    """If that process is still a run of this script, or of sandbox_db.py."""
    if pid is None:
        return False
    command = subprocess.run(["ps", "-p", str(pid), "-o", "command="], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True).stdout
    return "stack.py" in command or "sandbox_db.py" in command


def stop_group(process):
    """Stops a child and its own children. macOS answers EPERM for a group whose leader already died."""
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(process.pid, sig)
        except (ProcessLookupError, PermissionError):
            pass
        try:
            process.wait(timeout=25)  # the API gives a request 20 s to end
            return
        except subprocess.TimeoutExpired:
            continue


def port_in_use(port):
    """Looks at every address of localhost: Next.js listens on ::1 and the rest on 127.0.0.1."""
    for family, kind, _, _, address in socket.getaddrinfo("localhost", port, type=socket.SOCK_STREAM):
        with socket.socket(family, kind) as probe:
            probe.settimeout(0.5)
            if probe.connect_ex(address) == 0:
                return True
    return False


def wait_http(url, what, processes):
    for _ in range(240):
        if any(process.poll() is not None for process in processes):
            raise StackError("%s se paró al arrancar; mira su salida más arriba." % what)
        try:
            with urllib.request.urlopen(url, timeout=30):
                return
        except urllib.error.HTTPError as error:
            raise StackError("%s respondió %d en %s" % (what, error.code, url))
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    raise StackError("%s no respondió en %s" % (what, url))


def schema_fingerprint():
    """sha256 over every SQL file the composition includes, in order, by name and content."""
    digest, count = hashlib.sha256(), 0
    roots = {"/met/": MET, "/v20/": REV12}

    def visit(path):
        nonlocal count
        content = path.read_bytes()
        digest.update(path.name.encode() + b"\0" + content)
        count += 1
        for line in content.decode("utf-8").splitlines():
            included = re.match(r"\\ir?\s+'?([^'\s]+)'?\s*$", line)
            if included:
                name = included.group(1)
                root = next((roots[prefix] / name[len(prefix):] for prefix in roots if name.startswith(prefix)), path.parent / name)
                visit(root)

    visit(MET / "comun" / SCHEMA)
    return "%s (%d archivos)" % (digest.hexdigest()[:16], count)


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


def main(argv):
    if argv[:1] == ["_sweep"]:
        sweep(argv[1], int(argv[2]), sys.stdin)
        return 0
    if not argv or argv[0] not in PROFILES or argv[0] == "sandbox":
        sys.exit(__doc__)
    profile, rest = argv[0], argv[2:] if argv[1:2] == ["--"] else argv[1:]
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGHUP, interrupted)
    stack = Stack(profile)
    code = 0
    try:
        stack.preflight()
        stack.start_database()
        if profile == "db":
            if not rest:
                raise StackError("falta la orden: stack.py db -- cmd...")
            env = dict(os.environ, LIBOX_TEST_DATABASE_URL=stack.database_url())
            code = subprocess.run(rest, cwd=ROOT / "backend", env=env).returncode
        else:
            stack.start_provider()
            stack.start_api()
            stack.start_web()
            if profile == "e2e":
                env = dict(os.environ, LIBOX_E2E_URL="http://localhost:%d" % stack.web_port,
                           LIBOX_E2E_API_URL="http://127.0.0.1:%d" % stack.api_port,
                           LIBOX_E2E_CONTAINER=stack.container)
                code = subprocess.run([str(ROOT / "node_modules" / ".bin" / "playwright"), "test", *rest], cwd=ROOT, env=env).returncode
            else:
                print("\n  Libox en local: http://localhost:%d/organizadores\n  Ctrl-C lo para y borra la base.\n"
                      % stack.web_port, flush=True)
                stack.wait()
    except KeyboardInterrupt:
        print()
        code = 0 if profile == "up" else 130
    except (StackError, subprocess.CalledProcessError) as error:
        print("ERROR: %s" % error, file=sys.stderr)
        code = 1
    finally:
        # A second Ctrl-C must not leave the container behind.
        for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(sig, signal.SIG_IGN)
        stack.stop()
    return code


if __name__ == "__main__":
    if shutil.which("docker") is None:
        sys.exit("ERROR: no encuentro docker")
    sys.exit(main(sys.argv[1:]))
