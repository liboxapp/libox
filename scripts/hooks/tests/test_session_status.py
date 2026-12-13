"""Tests del hook SessionStart de estado del OS. Python 3.9+."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import session_status as s  # noqa: E402


class StatusLines(unittest.TestCase):
    def test_tres_lineas_mas_titulo(self):
        lines = s.status_lines("main", True, True)
        self.assertEqual(len(lines), 4)
        self.assertTrue(lines[0].startswith("## "))

    def test_reporta_rama(self):
        self.assertIn("chore/os-ia", s.status_lines("chore/os-ia", True, True)[1])

    def test_reporta_freeze(self):
        self.assertIn("congelado hasta D1", s.status_lines("main", True, True)[2])
        self.assertIn("verificar el doc 20", s.status_lines("main", False, True)[2])

    def test_reporta_verify(self):
        self.assertIn("sin fallos", s.status_lines("main", True, True)[3])
        self.assertIn("CON FALLOS", s.status_lines("main", True, False)[3])

    def test_reporta_verify_no_disponible(self):
        self.assertIn("no se pudo ejecutar", s.status_lines("main", True, None)[3])

    def test_freeze_no_cita_motivo_caducado(self):
        text = "\n".join(s.status_lines("main", True, True) + s.status_lines("main", False, True))
        self.assertNotIn("ASS-002", text)
        self.assertNotIn("TypeScript ratificado", text)
        line = s.status_lines("main", True, True)[2]
        self.assertIn("CLAUDE.md", line)
        self.assertIn(".claude/rules/src-congelado.md", line)

    def test_verify_declara_su_alcance(self):
        for ok in (True, False, None):
            line = s.status_lines("main", True, ok)[3]
            self.assertIn("canon del repositorio", line)
            self.assertIn("docs/linea-base", line)
            self.assertIn("no los paquetes externos", line)


class PayloadCwd(unittest.TestCase):
    def test_usa_el_cwd_del_payload_en_un_worktree(self):
        with tempfile.TemporaryDirectory() as tmp:
            main = Path(tmp) / "principal"
            work = Path(tmp) / "worktree"
            env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
            env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)

            def git(*args):
                subprocess.run(["git", "-C", str(main), *args], env=env, check=True,
                               capture_output=True, text=True)
            main.mkdir()
            git("init", "-q", "-b", "rama-a")
            git("-c", "user.name=x", "-c", "user.email=x@liboxapp.com",
                "commit", "-q", "--allow-empty", "-m", "x")
            git("worktree", "add", "-q", "-b", "rama-b", str(work))
            hook_env = dict(env, CLAUDE_PROJECT_DIR=str(main))
            result = subprocess.run([sys.executable, s.__file__], env=hook_env,
                                    input=json.dumps({"cwd": str(work)}),
                                    capture_output=True, text=True, timeout=30)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("`rama-b`", result.stdout)
            self.assertNotIn("`rama-a`", result.stdout)
            # Sin cwd en el payload conserva el comportamiento anterior.
            result = subprocess.run([sys.executable, s.__file__], env=hook_env,
                                    input="", capture_output=True, text=True, timeout=30)
            self.assertIn("`rama-a`", result.stdout)


if __name__ == "__main__":
    unittest.main()
