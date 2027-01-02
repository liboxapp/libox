"""The parts of stack.py that would leave a container behind, or remove somebody else's."""
import os
import pathlib
import re
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

import stack


def result(code=0, out="", err=""):
    return subprocess.CompletedProcess([], code, out, err)


class FakeDocker:
    """Answers like docker for one container and remembers what it was asked."""

    def __init__(self, module="mvp1", pid=None, unseen=0, taken=False):
        self.id, self.labels = "4d60bf3e9882", {"libox.modulo": module, "libox.pid": str(pid or "")}
        self.unseen = unseen  # times that nobody finds it yet: docker gives the name before the container
        self.taken = taken  # the name, when the run asks for it
        self.removed = False

    def __call__(self, *args):
        if args[0] == "inspect":
            if self.removed or self.unseen > 0:
                self.unseen -= 1
                return result(1, err="Error: No such object")
            answer = args[2].replace("{{ .Id }}", self.id)
            for name, value in self.labels.items():
                answer = answer.replace('{{ index .Config.Labels "%s" }}' % name, value)
            return result(out=answer + "\n")
        if args[0] == "run" and self.taken:
            return result(125, err='Conflict. The container name "/x" is already in use by container "4d60".')
        if args[0] == "rm":
            self.removed = "-v" in args
            self.removed_by = args[-1]
        return result()


class Types(unittest.TestCase):
    def test_a_page_that_is_gone_does_not_stop_the_build(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            stale = [root / name for name in (".next/types", ".next/dev/types", ".next-local/types")]
            served = root / ".next-local" / "server"
            for one in [*stale, served]:
                one.mkdir(parents=True)
            stack.forget_types(root)
            self.assertEqual([one.exists() for one in stale], [False] * 3)
            self.assertTrue(served.exists())


class Stop(unittest.TestCase):
    def test_leaves_the_container_of_the_run_that_got_the_name_first(self):
        docker = FakeDocker(pid=1)
        with mock.patch.object(stack, "docker", docker):
            late = stack.Stack("e2e")
            late.container_started = True
            late.stop()
        self.assertFalse(docker.removed)

    def test_leaves_a_container_that_appears_while_it_cleans_up(self):
        docker = FakeDocker(pid=1, unseen=1)
        with mock.patch.object(stack, "docker", docker):
            late = stack.Stack("e2e")
            late.container_started = True
            with mock.patch.object(stack, "say") as say:
                late.stop()
        self.assertFalse(docker.removed)
        say.assert_not_called()  # it would seem that the other run lost its database

    def test_removes_the_container_when_a_child_already_died(self):
        docker = FakeDocker(pid=os.getpid())
        with mock.patch.object(stack, "docker", docker):
            running = stack.Stack("e2e")
            running.container_started = True
            child = subprocess.Popen([sys.executable, "-c", "pass"], start_new_session=True)
            time.sleep(0.5)
            running.processes.append(child)
            running.stop()
        self.assertTrue(docker.removed)
        self.assertEqual(docker.removed_by, docker.id)  # its name may be of another run by then

    def test_stops_the_children_of_a_child(self):
        script = "import subprocess, sys; print(subprocess.Popen(['sleep', '60']).pid, flush=True); sys.stdin.read()"
        child = subprocess.Popen([sys.executable, "-c", script], start_new_session=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        grandchild = int(child.stdout.readline())
        stack.stop_group(child)
        child.stdin.close()
        child.stdout.close()
        time.sleep(0.2)
        with self.assertRaises(ProcessLookupError):
            os.kill(grandchild, 0)


class Sweep(unittest.TestCase):
    def sweep(self, docker, *after):
        child = subprocess.Popen(["sleep", "60"], start_new_session=True)
        self.addCleanup(child.wait)
        self.addCleanup(child.kill)
        with mock.patch.object(stack, "docker", docker):
            stack.sweep("up", 4242, ["%d\n" % child.pid, *after])
        return child.poll()

    def test_cleans_up_after_a_run_that_was_killed(self):
        docker = FakeDocker(pid=4242)
        self.assertEqual(self.sweep(docker), -signal.SIGTERM)
        self.assertTrue(docker.removed)

    def test_leaves_the_container_of_the_next_run(self):
        docker = FakeDocker(pid=1)
        self.sweep(docker)
        self.assertFalse(docker.removed)

    def test_leaves_a_container_of_somebody_else_without_a_trace(self):
        docker = FakeDocker(module="orga", pid=4242)
        self.sweep(docker)
        self.assertFalse(docker.removed)

    def test_does_nothing_after_a_run_that_cleaned_up_itself(self):
        docker = FakeDocker(pid=4242)
        self.assertIsNone(self.sweep(docker, "done\n"))
        self.assertFalse(docker.removed)


class Preflight(unittest.TestCase):
    def test_leaves_the_container_of_a_run_that_started_while_it_waited(self):
        docker = FakeDocker(pid=4242)
        with mock.patch.object(stack, "docker", docker), mock.patch.object(stack, "port_in_use", lambda _: False), \
                mock.patch.object(stack, "is_running", mock.Mock(side_effect=[False, True])):
            with self.assertRaisesRegex(stack.StackError, "ya hay una ejecución abierta"):
                stack.Stack("up").preflight()
        self.assertFalse(docker.removed)

    def preflight(self, docker, **patches):
        with mock.patch.object(stack, "SWEEP_SECONDS", 0), mock.patch.object(stack, "docker", docker), \
                mock.patch.object(stack, "port_in_use", patches.get("port", lambda _: False)):
            stack.Stack(patches.get("profile", "up")).preflight()

    def test_leaves_the_container_of_an_open_run(self):
        for name, profile in (("stack.py", "db"), ("sandbox_db.py", "sandbox")):
            script = "import time; print(flush=True); time.sleep(60)  # " + name
            other = subprocess.Popen([sys.executable, "-c", script], stdout=subprocess.PIPE)
            try:
                # Until it runs, `ps` may give a cut command: on macOS, Python starts itself twice.
                other.stdout.readline()
                docker = FakeDocker(pid=other.pid)
                with self.assertRaisesRegex(stack.StackError, "ejecución abierta"):
                    self.preflight(docker, profile=profile)
                self.assertFalse(docker.removed)
            finally:
                other.kill()
                other.wait()
                other.stdout.close()

    def test_leaves_a_container_that_appears_after_the_check(self):
        docker = FakeDocker(pid=4242, unseen=1)
        with self.assertRaisesRegex(stack.StackError, "acaba de empezar"):
            self.preflight(docker)
        self.assertFalse(docker.removed)

    def test_says_that_another_run_took_the_name(self):
        docker = FakeDocker(taken=True)
        with mock.patch.object(stack, "docker", docker), mock.patch.object(stack.Stack, "start_sweeper"):
            with self.assertRaisesRegex(stack.StackError, "acaba de empezar"):
                stack.Stack("e2e").start_database()

    def test_removes_a_leftover(self):
        # 1: another program has the number now. None: from before the containers said whose they are.
        for pid in (999999, 1, None):
            docker = FakeDocker(pid=pid)
            self.preflight(docker)
            self.assertTrue(docker.removed)

    def test_starts_when_there_is_nothing_to_remove(self):
        docker = FakeDocker(unseen=9)
        self.preflight(docker)
        self.assertFalse(docker.removed)

    def test_busy_port_removes_nothing(self):
        docker = FakeDocker()
        with self.assertRaisesRegex(stack.StackError, "3000 está ocupado"):
            self.preflight(docker, port=lambda port: port == 3000)
        self.assertFalse(docker.removed)

    def test_the_port_of_the_provider_has_to_be_free(self):
        with self.assertRaisesRegex(stack.StackError, "8090 está ocupado"):
            self.preflight(FakeDocker(), port=lambda port: port == 8090)

    def test_never_touches_a_container_of_somebody_else(self):
        docker = FakeDocker(module="orga")
        with self.assertRaisesRegex(stack.StackError, "no lo toco"):
            self.preflight(docker)
        self.assertFalse(docker.removed)


class Ports(unittest.TestCase):
    def test_sees_a_server_that_only_listens_on_ipv6(self):
        with socket.socket(socket.AF_INET6, socket.SOCK_STREAM) as server:
            server.bind(("::1", 0))
            server.listen()
            self.assertTrue(stack.port_in_use(server.getsockname()[1]))


class OnlyThisMachine(unittest.TestCase):
    """The accounts and their password are public: listening on every address would open them to the network."""

    def test_the_database(self):
        asked = []

        def refuse(*args):
            asked.append(args)
            return result(1)

        with mock.patch.object(stack, "docker", refuse), mock.patch.object(stack.Stack, "start_sweeper"):
            with self.assertRaisesRegex(stack.StackError, "no arrancó"):
                stack.Stack("up").start_database()
        run = asked[0]
        published = [run[at + 1] for at, arg in enumerate(run) if arg in ("-p", "--publish")]
        self.assertEqual(published, ["127.0.0.1:55417:5432"])
        self.assertNotIn("--network", run)

    def spawned(self, start, on=None):
        with mock.patch.object(stack.subprocess, "run", return_value=result()), mock.patch.object(stack, "wait_http"), \
                mock.patch.object(stack.os.path, "exists", return_value=True), mock.patch.object(stack.Stack, "spawn") as spawn:
            start(on or stack.Stack("up"))
        command, _, env = spawn.call_args.args
        return command, env

    def test_the_api(self):
        _, env = self.spawned(stack.Stack.start_api)
        self.assertEqual(env["LIBOX_API_ADDR"], "127.0.0.1:8080")
        self.assertEqual(env["LIBOX_AUTH_URL"], "http://127.0.0.1:8090/auth/v1")

    def test_the_provider(self):
        command, env = self.spawned(stack.Stack.start_provider)
        self.assertTrue(command[0].endswith("/backend/bin/localauth"))
        self.assertEqual(env["LIBOX_AUTH_ADDR"], "127.0.0.1:8090")
        self.assertEqual(env["LIBOX_ENV"], "local")

    def test_the_web(self):
        command, _ = self.spawned(stack.Stack.start_web)
        self.assertEqual(command[command.index("--hostname") + 1], "localhost")


    def test_the_service_key_is_drawn_for_each_run_and_only_for_who_uses_it(self):
        """Whoever has it creates and deletes accounts in the provider."""
        keys = set()
        for _ in range(2):
            one = stack.Stack("up")
            _, provider = self.spawned(stack.Stack.start_provider, one)
            _, api = self.spawned(stack.Stack.start_api, one)
            _, web = self.spawned(stack.Stack.start_web, one)
            self.assertEqual(provider["LIBOX_AUTH_SERVICE_KEY"], api["LIBOX_AUTH_SERVICE_KEY"])
            self.assertGreaterEqual(len(api["LIBOX_AUTH_SERVICE_KEY"]), 32)
            self.assertNotIn("LIBOX_AUTH_SERVICE_KEY", web)
            self.assertEqual(provider["LIBOX_DATABASE_URL"], api["LIBOX_DATABASE_URL"])
            self.assertNotIn("LIBOX_DATABASE_URL", web)
            keys.add(api["LIBOX_AUTH_SERVICE_KEY"])
        self.assertEqual(len(keys), 2)


class Seeds(unittest.TestCase):
    def test_the_accounting_month_is_the_one_of_the_market(self):
        """On the last evening of a month it is already the next one in UTC, and the market would not open."""
        seed = (stack.ROOT / "local" / "seed_market.sql").read_text()
        periods = re.search(r"INSERT INTO accounting_periods.*?;", seed, re.S).group()
        self.assertIn("market_calendar_day(", periods)
        self.assertNotIn("CURRENT_DATE", periods)


class Usage(unittest.TestCase):
    def test_the_profile_of_the_other_script_is_not_one_of_this(self):
        for argv in ([], ["nothing"], ["sandbox"]):
            with self.subTest(argv), self.assertRaisesRegex(SystemExit, "stack.py up"):
                stack.main(argv)


class Signals(unittest.TestCase):
    def test_a_second_hangup_does_not_interrupt_the_cleanup(self):
        seen = []
        with mock.patch.object(stack.Stack, "preflight", side_effect=stack.StackError("x")), \
                mock.patch.object(stack.Stack, "stop", lambda _: seen.append(signal.getsignal(signal.SIGHUP))):
            before = {sig: signal.getsignal(sig) for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)}
            try:
                self.assertEqual(stack.main(["db", "--", "true"]), 1)
            finally:
                for sig, handler in before.items():
                    signal.signal(sig, handler)
        self.assertEqual(seen, [signal.SIG_IGN])


if __name__ == "__main__":
    unittest.main()
