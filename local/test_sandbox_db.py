"""The parts of sandbox_db.py that could send the database to the wrong place, open it or tell its password."""
import base64
import contextlib
import hashlib
import hmac
import io
import re
import subprocess
import unittest
from unittest import mock

import sandbox_db
import stack

GAP = "[YOUR-DATABASE-PASSWORD]"
ADDRESS = "postgresql://postgres.abcdefghijklmnopqrst:" + GAP + "@aws-1-us-east-1.pooler.supabase.com:5432/postgres"
TARGET = sandbox_db.Target("aws-1-us-east-1.pooler.supabase.com", 5432, "postgres.abcdefghijklmnopqrst", "postgres", "a-secret")


def result(code=0, out="", err=""):
    return subprocess.CompletedProcess([], code, out, err)


class Address(unittest.TestCase):
    def test_reads_what_supabase_shows(self):
        self.assertEqual(sandbox_db.parse_address(" %s \n" % ADDRESS), TARGET._replace(password=None))

    def test_what_is_between_brackets_is_not_the_password(self):
        """Supabase renamed the gap in November of 2026, and its text went out as if it were the password."""
        for shown in ("[YOUR-PASSWORD]", "[your password]", "[a-secret]", ""):
            with self.subTest(shown):
                self.assertIsNone(sandbox_db.parse_address(ADDRESS.replace(GAP, shown)).password)

    def test_takes_the_password_if_it_is_already_there(self):
        for written, password in (("a-secret", "a-secret"), ("p%40ss%2Fword", "p@ss/word"), ("with@inside", "with@inside")):
            self.assertEqual(sandbox_db.parse_address(ADDRESS.replace(GAP, written)).password, password)

    def test_refuses_the_addresses_that_do_not_serve(self):
        for wrong, says in (
            ("", "no es una dirección"),
            ("aws-1-us-east-1.pooler.supabase.com", "no es una dirección"),
            (ADDRESS.replace(":5432", ":6543"), "Session pooler"),
            (ADDRESS.replace("aws-1-us-east-1.pooler.supabase.com", "db.abcdefghijklmnopqrst.supabase.co"), "Session pooler"),
            (ADDRESS.replace("aws-1-us-east-1.pooler.supabase.com", "pooler.supabase.com.evil.example"), "Session pooler"),
            (ADDRESS.replace("postgres.abcdefghijklmnopqrst", "postgres"), "Session pooler"),
            (ADDRESS.replace("postgres.abc", "libox_api.abc"), "Session pooler"),
        ):
            with self.subTest(wrong), self.assertRaisesRegex(stack.StackError, says):
                sandbox_db.parse_address(wrong)

    def test_never_repeats_what_was_pasted(self):
        for wrong in ("a-secret", ADDRESS.replace(GAP, "a-secret").replace(":5432", ":6543")):
            with self.assertRaises(stack.StackError) as refused:
                sandbox_db.parse_address(wrong)
            self.assertNotIn("a-secret", str(refused.exception))

    def test_the_application_enters_as_itself(self):
        self.assertEqual(
            sandbox_db.application_url(TARGET, "made-here"),
            "postgresql://libox_api.abcdefghijklmnopqrst:made-here@aws-1-us-east-1.pooler.supabase.com:5432/postgres?sslmode=require")
        # Without a pooler in front there is no project in the name.
        self.assertIn("//libox_api:made-here@", sandbox_db.application_url(TARGET._replace(user="postgres"), "made-here"))


class Ask(unittest.TestCase):
    def ask(self, *pasted):
        with mock.patch.object(sandbox_db.getpass, "getpass", side_effect=pasted), contextlib.redirect_stdout(io.StringIO()):
            return sandbox_db.ask()

    def test_takes_the_address_and_then_the_password(self):
        self.assertEqual(self.ask(ADDRESS, "a-secret"), TARGET)

    def test_a_space_that_came_with_the_paste_is_not_part_of_it(self):
        self.assertEqual(self.ask(ADDRESS, " a-secret "), TARGET)

    def test_the_address_pasted_twice_is_told_at_once(self):
        """Nothing shows while pasting, so nobody sees the slip, and Supabase only says that the password is wrong."""
        with self.assertRaisesRegex(stack.StackError, "otra vez la dirección"):
            self.ask(ADDRESS, ADDRESS)


class Verifier(unittest.TestCase):
    def test_is_the_one_of_the_example_of_rfc_7677(self):
        salt = "W22ZaJ0SNY7soEsUEjb6gQ=="
        nonce = "rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0"
        exchange = ("n=user,r=rOprNGfwEbeRWgbNEkqO,r=%s,s=%s,i=4096,c=biws,r=%s" % (nonce, salt, nonce)).encode()

        mechanism, cost, keys = sandbox_db.scram_verifier("pencil", base64.b64decode(salt)).split("$")

        self.assertEqual((mechanism, cost), ("SCRAM-SHA-256", "4096:" + salt))
        stored, server = (base64.b64decode(key) for key in keys.split(":"))
        signature = hmac.digest(server, exchange, "sha256")
        self.assertEqual(base64.b64encode(signature).decode(), "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=")
        proof = base64.b64decode("dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=")
        client = bytes(a ^ b for a, b in zip(proof, hmac.digest(stored, exchange, "sha256")))
        self.assertEqual(hashlib.sha256(client).digest(), stored)


def entry(name, sql, kind="TABLE"):
    return "--\n-- Name: %s; Type: %s; Schema: public; Owner: -\n--\n\n%s\n\n" % (name, kind, sql)


class Dump(unittest.TestCase):
    HEADER = "--\n-- PostgreSQL database dump\n--\n\n\\restrict abc\n\nSET row_security = off;\n\n"
    FOOTER = "--\n-- PostgreSQL database dump complete\n--\n\n\\unrestrict abc\n"

    def test_travels_in_a_few_requests(self):
        dump = self.HEADER + "".join(entry(name, "CREATE TABLE %s ();" % name) for name in "abcde") + self.FOOTER
        sent = sandbox_db.in_requests(dump, 2)
        self.assertEqual([[name for name in "abcde" if "CREATE TABLE %s ();" % name in one] for one in sent], [["a", "b"], ["c", "d"], ["e"]])
        self.assertEqual([one.count("EXECUTE") for one in sent], [1, 1, 1])
        self.assertIn("SET row_security = off;", sent[0])

    def test_the_rows_of_a_table_are_an_entry_too(self):
        rows = entry("a", "INSERT INTO a VALUES (1);", "TABLE DATA").replace("-- Name", "-- Data for Name")
        self.assertEqual(len(sandbox_db.in_requests(self.HEADER + entry("a", "CREATE TABLE a (b int);") + rows, 1)), 2)

    def test_leaves_out_the_orders_that_only_psql_understands(self):
        text_of_a_function = "SELECT $$\n  \\restrict in a text$$;"
        sent = "".join(sandbox_db.in_requests(self.HEADER + entry("a", text_of_a_function) + self.FOOTER, 9))
        self.assertIn(text_of_a_function, sent)
        self.assertNotRegex(sent, r"(?m)^\\")

    def test_refuses_a_dump_that_would_end_the_quotes(self):
        with self.assertRaisesRegex(stack.StackError, "volcado"):
            sandbox_db.in_requests("SELECT 1; $libox_dump$; DROP SCHEMA public;", 9)


class Replace(unittest.TestCase):
    def test_every_schema_that_the_seed_creates_goes_away_with_the_old_base(self):
        """Otherwise the copy finds it there, and stops half way."""
        seeds = "".join((sandbox_db.stack.ROOT / "local" / name).read_text(encoding="utf-8") for name in ("seed.sql", "seed_market.sql"))
        created = set(re.findall(r"^CREATE SCHEMA (\w+);", seeds, re.M))
        self.assertEqual(created, {"local_auth", "local_owner"})
        for schema in created:
            with self.subTest(schema):
                before_the_copy = sandbox_db.EMPTY if schema == "local_auth" else sandbox_db.REMOVE_HELPERS
                self.assertRegex(before_the_copy, r"DROP SCHEMA (IF EXISTS )?%s CASCADE;" % schema)


class Remote(unittest.TestCase):
    def ask(self, answer, target=TARGET):
        with mock.patch.object(sandbox_db.subprocess, "run", return_value=answer) as run:
            try:
                return run, sandbox_db.remote(stack.Stack("sandbox"), target, "SELECT 1")
            except stack.StackError as error:
                return run, error

    def test_the_password_is_not_in_the_command(self):
        run, _ = self.ask(result(out="1\n"))
        command = run.call_args.args[0]
        self.assertNotIn("a-secret", " ".join(command))
        self.assertEqual(run.call_args.kwargs["env"]["PGPASSWORD"], "a-secret")
        self.assertIn("PGPASSWORD", command)  # docker passes on only the variables that it is told
        self.assertIn("sslmode=require", " ".join(command))

    def test_an_error_says_why_and_not_the_whole_dump(self):
        _, error = self.ask(result(3, err="psql:<stdin>:9: ERROR:  relation \"a\" already exists\nCONTEXT:  SQL statement \"" + "x" * 5000))
        self.assertIn('relation "a" already exists', str(error))
        self.assertLess(len(str(error)), 500)

    def test_a_wrong_password_is_told_as_such(self):
        _, error = self.ask(result(2, err='psql: error: connection to server at "x" failed: FATAL:  password authentication failed for user "postgres"'))
        self.assertIsInstance(error, sandbox_db.Refused)
        self.assertIn("contraseña", str(error))
        self.assertIn("no la de tu cuenta", str(error))
        self.assertIn("Reset database password", str(error))

    def test_only_the_owner_is_told_to_change_it(self):
        """The one of the application is made here: another for the owner would not mend it."""
        _, error = self.ask(result(2, err='FATAL:  password authentication failed for user "libox_api"'), sandbox_db.as_application(TARGET, "made-here"))
        self.assertIn("contraseña de libox_api", str(error))
        self.assertNotIn("Reset", str(error))

    def test_says_when_supabase_has_shut_the_door(self):
        _, error = self.ask(result(2, err="FATAL:  (ECIRCUITBREAKER) too many authentication failures, new connections are temporarily blocked"))
        self.assertIsInstance(error, sandbox_db.NoEntry)
        self.assertIn("dos minutos", str(error))

    def test_not_getting_in_is_not_the_same_as_an_error_of_the_database(self):
        # The pooler has its own ways of saying that it does not know a role yet.
        _, outside = self.ask(result(2, err='psql: error: connection to server at "x" failed: FATAL:  Tenant or user not found'))
        _, inside = self.ask(result(3, err="psql:<stdin>:9: ERROR:  permission denied for schema public"))
        self.assertIsInstance(outside, sandbox_db.NoEntry)
        self.assertNotIsInstance(inside, sandbox_db.NoEntry)


class Check(unittest.TestCase):
    def check(self, *answers, password="made-here"):
        with mock.patch.object(sandbox_db, "remote", side_effect=answers) as remote, mock.patch.object(sandbox_db.time, "sleep") as sleep, \
                mock.patch.object(sandbox_db, "say") as say:
            sandbox_db.check(stack.Stack("sandbox"), TARGET, password)
        self.said = " ".join(call.args[0] for call in say.call_args_list)
        return remote, sleep

    def test_the_application_enters_with_its_own_password(self):
        remote, _ = self.check("", "0\n")
        entered = remote.call_args.args[1]
        self.assertEqual((entered.user, entered.password), ("libox_api.abcdefghijklmnopqrst", "made-here"))
        self.assertIn("la aplicación entra", self.said)

    def test_without_a_new_password_it_looks_from_the_owner_and_does_not_say_that_the_application_enters(self):
        remote, _ = self.check("", "0\n", password=None)
        self.assertEqual(remote.call_args.args[1], TARGET)
        self.assertIn("SET ROLE libox_app", remote.call_args.args[2])
        self.assertNotIn("la aplicación entra", self.said)

    def test_waits_while_the_pooler_learns_the_password(self):
        _, sleep = self.check("", sandbox_db.NoEntry("x"), sandbox_db.NoEntry("x"), "0\n")
        self.assertEqual(sleep.call_count, 2)

    def test_gives_up_before_the_pooler_blocks_this_mac(self):
        # Ten failures in 150 seconds, and it blocks the address for two minutes.
        with self.assertRaisesRegex(stack.StackError, "la aplicación no entra"):
            self.check("", *[sandbox_db.NoEntry("x")] * 20)
        self.assertLess(len(sandbox_db.WAITS) + 1, 8)

    def test_does_not_wait_for_what_waiting_does_not_mend(self):
        with self.assertRaisesRegex(stack.StackError, "la aplicación no entra. x"):
            self.check("", stack.StackError("x"))

    def test_says_who_can_still_get_in(self):
        with self.assertRaisesRegex(stack.StackError, "anon, service_role. No la uses"):
            self.check("anon, service_role\n")


class Password(unittest.TestCase):
    """Render goes on calling with the one that it has: a new one on every load would get it blocked."""

    def load(self, found, answer="", check=None):
        sent, self.copied = [], []
        with mock.patch.multiple(sandbox_db, destination=lambda *_: found, check=mock.Mock(side_effect=check), to_clipboard=self.copied.append,
                                 query=lambda *_: "", read=lambda *_: "", remote=lambda _, __, sql: sent.append(sql), say=mock.DEFAULT), \
                mock.patch.object(stack.Stack, "psql", return_value=result()), \
                mock.patch.object(stack, "schema_fingerprint", return_value="x"), \
                mock.patch("builtins.input", return_value=answer) as asked, mock.patch("builtins.print"):
            address = sandbox_db.load(stack.Stack("sandbox"), TARGET)
        self.assertEqual(self.copied, [address] if address else [])
        return address, "PASSWORD" in sent[0], asked.called

    def test_the_first_load_makes_one(self):
        self.assertEqual(self.load("empty")[1:], (True, False))

    def test_a_reload_leaves_the_one_that_render_has(self):
        self.assertEqual(self.load("ours", "sí"), (None, False, True))
        self.assertEqual(self.load("ours", " Si "), (None, False, True))

    def test_a_reload_makes_another_if_it_was_lost(self):
        for answer in ("no", ""):
            address, changed, _ = self.load("ours", answer)
            self.assertTrue(changed)
            self.assertIn("//libox_api.abcdefghijklmnopqrst:", address)

    def test_after_a_cut_it_makes_another_without_asking(self):
        # The cut may have come before the application had any.
        self.assertEqual(self.load("half", "sí")[1:], (True, False))

    def test_the_new_one_is_handed_over_even_if_the_application_does_not_enter_yet(self):
        # The one that Render had no longer serves, and nobody else knows this one.
        with self.assertRaises(stack.StackError):
            self.load("ours", "no", check=stack.StackError("x"))
        self.assertIn("//libox_api.abcdefghijklmnopqrst:", self.copied[0])


class Destination(unittest.TestCase):
    """Only an empty database, or one that this script loaded before, is written to."""

    def prepare(self, found, answer=""):
        with mock.patch.object(sandbox_db, "remote", return_value=found) as remote, mock.patch("builtins.input", return_value=answer) as asked:
            state = sandbox_db.destination(stack.Stack("sandbox"), TARGET)
        self.assertEqual(remote.call_count, 1)  # it only looks
        return state, asked

    def knock(self, *answers):
        with mock.patch.object(sandbox_db, "remote", side_effect=answers) as remote, mock.patch.object(sandbox_db.time, "sleep") as sleep, \
                mock.patch.object(sandbox_db, "say"):
            try:
                return sandbox_db.destination(stack.Stack("sandbox"), TARGET), remote.call_count, sleep.call_count
            except stack.StackError as error:
                return error, remote.call_count, sleep.call_count

    def test_tries_again_because_the_pooler_refuses_a_password_that_was_just_changed(self):
        self.assertEqual(self.knock(sandbox_db.Refused("x"), "empty\n"), ("empty", 2, 1))

    def test_a_wrong_password_is_tried_three_times(self):
        """Repeating the order is what anybody does, and ten failures in 150 seconds block this Mac."""
        refused = sandbox_db.Refused("x")
        self.assertEqual(self.knock(*[refused] * 9), (refused, 3, 2))

    def test_only_the_password_is_tried_again(self):
        unknown = sandbox_db.NoEntry("x")
        self.assertEqual(self.knock(unknown), (unknown, 1, 0))

    def test_an_empty_one(self):
        state, asked = self.prepare("empty\n")
        self.assertEqual(state, "empty")
        asked.assert_not_called()

    def test_one_of_ours_is_replaced_if_the_person_says_so(self):
        state, asked = self.prepare("ours\n", "reemplazar")
        self.assertEqual(state, "ours")
        asked.assert_called_once()

    def test_one_of_ours_stays_if_not(self):
        for answer in ("", "sí", "no"):
            with self.subTest(answer), self.assertRaisesRegex(stack.StackError, "no se tocó"):
                self.prepare("ours\n", answer)

    def test_one_that_was_left_half_way_has_nothing_to_lose(self):
        state, asked = self.prepare("half\n")
        self.assertEqual(state, "half")
        asked.assert_not_called()

    def test_one_that_would_hide_every_row(self):
        with self.assertRaisesRegex(stack.StackError, "Enable RLS on new tables automatically"):
            self.prepare("rls\n")

    def test_somebody_elses_is_never_touched(self):
        # The roles alone give away another database of Libox, with its tables in another schema.
        with self.assertRaisesRegex(stack.StackError, r"\(a_table, el rol libox_api\): no lo toco"):
            self.prepare("other: a_table, el rol libox_api\n", "reemplazar")


if __name__ == "__main__":
    unittest.main()
