#!/usr/bin/env python3
"""Hook SessionStart: cuatro líneas de estado del OS de IA (rama, reserva del código, verify_corpus).

Lo que imprime por stdout entra al contexto de la sesión: se mantiene corto a propósito.
Python 3.9+. Ante error emite AVISO y sale 0.
"""
import json
import os
import subprocess
import sys
from typing import List, Optional

from guard_paths import warn
from corpus_check import verify_corpus, CorpusCheckUnavailable

RESERVE_RULE = os.path.join(".claude", "rules", "src-congelado.md")


def status_lines(branch: str, reserved: bool, verify_ok: Optional[bool]) -> List[str]:
    """Arma las cuatro líneas de estado.

    ``verify_ok`` es True (sin fallos), False (con fallos) o None (no se pudo ejecutar).
    """
    scope = "verify_corpus (canon del repositorio en `docs/linea-base`, no los paquetes externos)"
    if verify_ok is True:
        verify_line = "- {}: sin fallos".format(scope)
    elif verify_ok is False:
        verify_line = ("- {}: CON FALLOS — corre "
                       "`python3 verify_corpus.py --dir docs/linea-base`".format(scope))
    else:
        verify_line = ("- {}: no se pudo ejecutar — revisa "
                       "`python3 verify_corpus.py --dir docs/linea-base`".format(scope))
    return [
        "## Estado del OS de IA (auto)",
        "- Rama: `{}`".format(branch or "?"),
        ("- El código (`src/`, `backend/` y su configuración) está reservado a Diego y sus sesiones: "
         "ver `CLAUDE.md` y `.claude/rules/src-congelado.md`"
         if reserved else "- Falta la regla que reserva el código — no inferir que está abierto"),
        verify_line,
    ]


def payload_cwd(raw: str) -> Optional[str]:
    """Devuelve el ``cwd`` del payload JSON si viene; si no, None."""
    try:
        payload = json.loads(raw) if raw.strip() else {}
    except ValueError:
        return None
    cwd = payload.get("cwd") if isinstance(payload, dict) else None
    return cwd if isinstance(cwd, str) and cwd else None


def main() -> int:
    try:
        # En un worktree, CLAUDE_PROJECT_DIR apunta al checkout principal: manda el cwd del payload.
        root = payload_cwd(sys.stdin.read()) or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
        r = subprocess.run(["git", "-C", root, "rev-parse", "--abbrev-ref", "HEAD"],
                           capture_output=True, text=True, timeout=10)
        branch = r.stdout.strip() if r.returncode == 0 else "?"
        reserved = os.path.exists(os.path.join(root, RESERVE_RULE))
        try:
            ok, _ = verify_corpus(root)
        except CorpusCheckUnavailable:
            ok = None
        sys.stdout.write("\n".join(status_lines(branch, reserved, ok)) + "\n")
    except Exception:  # noqa: BLE001
        warn('session_status')
    return 0


if __name__ == "__main__":
    sys.exit(main())
