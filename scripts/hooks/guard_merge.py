"""B5: cuándo puede un agente integrar un PR. Ante cualquier duda, deniega.

Solo admite, como orden única y completa:
  gh pr merge <número> --rebase --match-head-commit <sha de 40 caracteres>
y solo con LIBOX_AGENTE_INTEGRA=1, que fija Diego en su .claude/settings.local.json.
Diseño: docs/superpowers/specs/2026-12-27-flujo-agente-integra-design.md
"""
import json
import re
import subprocess
import time

import guard_edit

REPO = 'liboxapp/libox'
AUTHOR = 'DianCotrina'
SWITCH = 'LIBOX_AGENTE_INTEGRA'
LABEL = 'espera-a-diego'
APP_CHECK = 'app'
BUDGET_SECONDS = 30
MERGE_RE = re.compile(r'gh pr merge ([1-9][0-9]*) --rebase --match-head-commit ([0-9a-f]{40})')

RESERVED_PREFIXES = ('docs/linea-base/', '.agents/', '.codex/')
RESERVED_NAMES = ('claude.md', 'agents.md', 'verify_corpus.py')


def parse(command):
    """(número, sha) si la orden es exactamente la admitida; si no, None."""
    match = MERGE_RE.fullmatch(command.strip(' \n'))
    return (int(match.group(1)), match.group(2)) if match else None


def reserved(path):
    key = path.casefold()
    return (guard_edit.is_os(key) or key.startswith(RESERVED_PREFIXES)
            or key.endswith('.sql') or key.rsplit('/', 1)[-1] in RESERVED_NAMES)


def run_gh(args, timeout):
    result = subprocess.run(['gh', *args], capture_output=True, timeout=timeout)
    result.check_returncode()
    return result.stdout.decode('utf-8')


def refusal(number, sha, gh):
    """Motivo para no integrar, o None. `gh(args)` devuelve la salida estándar."""
    pull = json.loads(gh(['api', f'repos/{REPO}/pulls/{number}']))
    if pull['state'] != 'open' or pull['draft']:
        return 'el PR no está abierto o es un borrador'
    if pull['base']['ref'] != 'main':
        return 'el PR no va a main'
    if pull['user']['login'] != AUTHOR:
        return 'el PR es de otra cuenta'
    if (pull['head']['repo'] or {}).get('full_name') != REPO:
        return 'el PR viene de un fork'
    if pull['head']['sha'] != sha:
        return 'el commit indicado no es el último del PR'
    # El historial, no las etiquetas de ahora: quitarla no libera el PR. Si Diego está de acuerdo, integra él.
    labels = gh(['api', '--paginate', f'repos/{REPO}/issues/{number}/events?per_page=100',
                 '--jq', '.[] | select(.event == "labeled") | .label.name']).splitlines()
    if LABEL in {name.casefold() for name in labels + [label['name'] for label in pull['labels']]}:
        return f'lleva o llevó la etiqueta {LABEL}'

    lines = gh(['api', '--paginate', f'repos/{REPO}/pulls/{number}/files?per_page=100',
                '--jq', '.[] | [.filename, .previous_filename] | @json']).splitlines()
    files = [json.loads(line) for line in lines]
    if not files or len(files) != pull['changed_files']:
        return 'no se pudo leer la lista completa de archivos'
    touched = sorted({path for pair in files for path in pair if path and reserved(path)})
    if touched:
        return 'toca rutas reservadas: ' + ', '.join(ascii(path) for path in touched[:5])

    required = set(gh(['api', f'repos/{REPO}/rules/branches/main', '--jq',
                       '.[] | select(.type == "required_status_checks")'
                       ' | .parameters.required_status_checks[].context']).splitlines())
    if APP_CHECK not in required:
        return f'el check {APP_CHECK} no es obligatorio en main'
    checks = json.loads(gh(['pr', 'checks', str(number), '--repo', REPO, '--required',
                            '--json', 'name,bucket']))
    passed = {check['name'] for check in checks if check['bucket'] == 'pass'}
    passed -= {check['name'] for check in checks if check['bucket'] != 'pass'}
    if required - passed:
        return 'checks obligatorios sin pasar o sin terminar: ' + ', '.join(sorted(required - passed))
    return None


def verdict(command, env, gh=None):
    """None si la orden no es la admitida o el interruptor está apagado; si no, (permitir, motivo)."""
    request = parse(command)
    if request is None or env.get(SWITCH) != '1':
        return None
    deadline = time.monotonic() + BUDGET_SECONDS
    try:
        reason = refusal(*request, gh or (lambda args: run_gh(args, max(1, deadline - time.monotonic()))))
    except Exception as error:  # sin red, sin gh o respuesta inesperada
        reason = f'no se pudo comprobar el PR ({type(error).__name__})'
    return reason is None, reason or ''
