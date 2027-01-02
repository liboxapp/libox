#!/usr/bin/env python3
"""Bloquea cambios al canon emitido y reserva el código a Diego. Python 3.9+."""
import os
import re
import subprocess
import sys

from git_objects import git, revisions, tree

VERSION = re.compile(r'[_-]V\d+\.')
# Regla: .claude/rules/src-congelado.md. Lo que no figura aquí solo entra en un PR de Diego.
OWNER = 'DianCotrina'
OPEN_FILES = {'README.md', 'CHANGELOG.md', '.release-please-manifest.json'}
# Documentos: ni el canon, ni rutas ocultas, ni SQL, código o configuración.
OPEN_DOCS = re.compile(r'docs/(?!linea-base/)(?:[^/.][^/]*/)*[^/.][^/]*\.(?:md|png|jpe?g|pdf|docx|xlsx)')
AGENT_FILES = {'claude.md', 'agents.md'}


def open_to_others(path, entries):
    if any(entry and entry[0] != b'100644' for entry in entries):
        return False  # enlaces simbólicos, submódulos y ejecutables
    return path in OPEN_FILES or (OPEN_DOCS.fullmatch(path) is not None
                                  and path.rsplit('/', 1)[-1].lower() not in AGENT_FILES)


def behind(base, head):
    try:
        git('merge-base', '--is-ancestor', base, head)
    except subprocess.CalledProcessError:
        return True
    return False


def violations(base, head, author):
    changed = {path for path in base.keys() | head.keys()
               if base.get(path) != head.get(path)}
    archived = {entry for path, entry in head.items() if path.startswith('docs/archive/')}
    errors = []
    for path in sorted(changed):
        if (path in base and path.startswith('docs/linea-base/')
                and VERSION.search(path.rsplit('/', 1)[-1])):
            if path in head or base[path] not in archived:
                errors.append(('canon inmutable (CD-07/CD-08)', path))
        if author != OWNER and not open_to_others(path, (base.get(path), head.get(path))):
            errors.append(('solo Diego cambia esta ruta; entréguele el cambio como parche', path))
    return errors


def history(base, head, author):
    """main recibe el PR commit a commit: lo que se toca y se deshace no se ve en el resultado,
    pero el rebase puede llevarlo a otra ruta. Un merge también decide dónde cae lo siguiente."""
    for line in git('rev-list', '--parents', base + '..' + head).decode('ascii').splitlines():
        oid, *parents = line.split()
        if len(parents) > 1:
            yield 'un PR de otra cuenta no lleva merges; rebáselo sobre main', oid
            continue
        before = tree(parents[0]) if parents else {}
        for reason, path in violations(before, tree(oid), author):
            yield reason + ' (en el commit ' + oid[:12] + '; una los commits)', path


def main():
    try:
        base, head = revisions()
        author = os.environ.get('PR_AUTHOR', '')
        errors = violations(tree(base), tree(head), author)
        if author != OWNER and not errors:
            errors = list(history(base, head, author))
    except (ValueError, OSError, subprocess.CalledProcessError):
        print('No se pudo verificar la política de rutas protegidas.', file=sys.stderr)
        return 2
    for reason, path in errors:
        # repr evita que nombres con saltos de línea inyecten comandos de Actions.
        print('DENY: ' + reason + ': ' + ascii(path))
    if errors and behind(base, head):
        print('La rama está atrasada respecto de main: rebásela antes de tocar nada. '
              'Las rutas de arriba pueden ser cambios de main y no suyos.')
    if not errors:
        print('Rutas protegidas: OK')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
