#!/usr/bin/env python3
"""Base y autor del PR de un grupo de la cola de integración. Python 3.9+.

`merge_group` no trae el PR. GitHub sí lo escribe en el nombre de la rama del grupo, junto al
commit sobre el que lo apoyó: gh-readonly-queue/main/pr-<número>-<sha>. Ante cualquier duda, falla.
"""
import argparse
import json
import os
import re
import subprocess
import sys

from git_objects import git

HEAD_REF = re.compile(r'(?:refs/heads/)?gh-readonly-queue/main/pr-([1-9][0-9]*)-([0-9a-f]{40})')
LOGIN = re.compile(r'[A-Za-z0-9_-]+(?:\[bot\])?')


def resolve(head_ref, head, repository, gh):
    """(base, autor). `gh(args)` devuelve la salida estándar."""
    match = HEAD_REF.fullmatch(head_ref)
    if not match:
        raise ValueError('rama de la cola no reconocida')
    number, base = match.groups()
    if not re.fullmatch(r'[0-9a-f]{40}', head) or head == base:
        raise ValueError('grupo sin commits')
    git('merge-base', '--is-ancestor', base, head)
    pull = json.loads(gh(['api', 'repos/' + repository + '/pulls/' + number]))
    author = pull['user']['login']
    if pull['number'] != int(number) or pull['base']['ref'] != 'main' or not LOGIN.fullmatch(author):
        raise ValueError('el PR no es el esperado')
    return base, author


def run_gh(args):
    return subprocess.check_output(['gh', *args], stderr=subprocess.PIPE, timeout=60)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--head-ref', required=True)
    parser.add_argument('--head', required=True)
    args = parser.parse_args()
    try:
        base, author = resolve(args.head_ref, args.head, os.environ['GITHUB_REPOSITORY'], run_gh)
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError) as error:
        print('No se pudo identificar el PR del grupo: ' + type(error).__name__, file=sys.stderr)
        return 2
    print('base=' + base)
    print('author=' + author)
    return 0


if __name__ == '__main__':
    sys.exit(main())
