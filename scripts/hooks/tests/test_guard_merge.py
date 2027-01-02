"""Tests de B5: cuándo puede integrar un agente. Sin red: `gh` se simula."""
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import guard_bash  # noqa: E402
import guard_merge as m  # noqa: E402

SHA = 'a' * 40
COMMAND = f'gh pr merge 12 --rebase --match-head-commit {SHA}'
ON = {m.SWITCH: '1'}


def github(files=(('src/app/page.tsx', None),), checks=(('app', 'pass'), ('verify', 'pass')),
           required=('app', 'verify'), labeled=(), **pull):
    """`gh` simulado: un PR normal de Diego, salvo lo que se cambie."""
    data = {'state': 'open', 'draft': False, 'base': {'ref': 'main'}, 'user': {'login': m.AUTHOR},
            'head': {'sha': SHA, 'repo': {'full_name': m.REPO}}, 'labels': [],
            'changed_files': len(files), **pull}

    def gh(args):
        query = ' '.join(args)
        if args[0] == 'pr':
            return json.dumps([{'name': n, 'bucket': b} for n, b in checks])
        if '/rules/branches/main' in query:
            return ''.join(name + '\n' for name in required)
        if '/events?' in query:
            return ''.join(name + '\n' for name in labeled)
        if '/files?' in query:
            return ''.join(json.dumps(list(pair)) + '\n' for pair in files)
        return json.dumps(data)
    return gh


class B5Integra(unittest.TestCase):
    def assertRefused(self, reason, gh):
        allowed, why = m.verdict(COMMAND, ON, gh)
        self.assertFalse(allowed)
        self.assertIn(reason, why)

    def test_integra_un_pr_normal(self):
        self.assertEqual(m.verdict(COMMAND, ON, github()), (True, ''))

    def test_sin_interruptor_no_decide(self):
        for env in ({}, {m.SWITCH: '0'}, {m.SWITCH: ''}):
            with self.subTest(env=env):
                self.assertIsNone(m.verdict(COMMAND, env, github()))

    def test_solo_admite_la_orden_exacta(self):
        for command in (f'{COMMAND} --admin', f'{COMMAND} --auto', f'{COMMAND} -R o/r',
                        f'{COMMAND}; gh pr merge 13', f'{COMMAND} && git push', f'{COMMAND}\ngh pr merge 13',
                        f'{COMMAND} > x', f'cd x && {COMMAND}', f'GH_REPO=o/r {COMMAND}',
                        f'{m.SWITCH}=1 {COMMAND}', 'gh pr merge 12 --rebase',
                        f'gh pr merge --rebase --match-head-commit {SHA}',
                        'gh pr merge 12 --rebase --match-head-commit abc123',
                        f'gh pr merge 12 --squash --match-head-commit {SHA}',
                        f'gh pr merge ١٢ --rebase --match-head-commit {SHA}'):
            with self.subTest(command=command):
                self.assertIsNone(m.verdict(command, ON, github()))

    def test_rutas_reservadas(self):
        for path in ('db/001_init.sql', 'DB/001.SQL', 'docs/linea-base/LIBOX_PRD_V9.md', 'verify_corpus.py',
                     'scripts/hooks/guard_bash.py', 'scripts/ci/check_commit_messages.py',
                     '.github/workflows/app.yml', '.claude/rules/git.md', '.claude/skills/libox-pr/SKILL.md',
                     '.claude/settings.json', '.agents/skills/x', '.codex/hooks.json',
                     'CLAUDE.md', 'AGENTS.md', 'src/CLAUDE.md'):
            with self.subTest(path=path):
                self.assertRefused('rutas reservadas', github(files=(('README.md', None), (path, None))))

    def test_rutas_parecidas_no_reservadas(self):
        for path in ('src/lib/sql.ts', 'docs/equipo/linea-base.md', 'docs/CLAUDE.md.txt', 'scripts/contracts/x.py'):
            with self.subTest(path=path):
                self.assertFalse(m.reserved(path))

    def test_renombrar_desde_una_ruta_reservada(self):
        self.assertRefused('rutas reservadas', github(files=(('docs/x.md', 'docs/linea-base/x.md'),)))

    def test_lista_de_archivos_incompleta_o_vacia(self):
        self.assertRefused('lista completa', github(changed_files=4000))
        self.assertRefused('lista completa', github(files=()))

    def test_etiqueta(self):
        self.assertRefused(m.LABEL, github(labels=[{'name': 'bug'}, {'name': 'Espera-a-Diego'}]))

    def test_quitar_la_etiqueta_no_libera_el_pr(self):
        self.assertRefused(m.LABEL, github(labels=[], labeled=('bug', m.LABEL)))
        self.assertEqual(m.verdict(COMMAND, ON, github(labeled=('bug',))), (True, ''))

    def test_origen_y_estado(self):
        for reason, change in (
                ('otra cuenta', {'user': {'login': 'github-actions[bot]'}}),
                ('fork', {'head': {'sha': SHA, 'repo': {'full_name': 'otro/libox'}}}),
                ('fork', {'head': {'sha': SHA, 'repo': None}}),
                ('último del PR', {'head': {'sha': 'b' * 40, 'repo': {'full_name': m.REPO}}}),
                ('no va a main', {'base': {'ref': 'otra'}}),
                ('abierto', {'state': 'closed'}), ('abierto', {'draft': True})):
            with self.subTest(reason=reason, change=change):
                self.assertRefused(reason, github(**change))

    def test_checks(self):
        for bucket in ('fail', 'pending', 'skipping', 'cancel'):
            with self.subTest(bucket=bucket):
                self.assertRefused('terminar: verify', github(checks=(('app', 'pass'), ('verify', bucket))))
        self.assertRefused('terminar: verify', github(checks=(('app', 'pass'),)))
        self.assertRefused('terminar: app, verify', github(checks=()))
        self.assertRefused('terminar: app', github(checks=(('app', 'pass'), ('app', 'fail'), ('verify', 'pass'))))
        self.assertRefused('app no es obligatorio', github(required=('verify',)))
        self.assertRefused('app no es obligatorio', github(required=()))

    def test_sin_red_deniega(self):
        def gh(args):
            raise OSError('sin red')
        self.assertRefused('no se pudo comprobar', gh)

    def test_respuesta_inesperada_deniega(self):
        self.assertRefused('no se pudo comprobar', lambda args: '{}')


class B5EnElGuard(unittest.TestCase):
    """El guard completo: la decisión de guard_merge manda sobre la denegación general."""

    def decide(self, command, env, gh=None):
        with mock.patch.object(m, 'run_gh', lambda args, timeout: (gh or github())(args)):
            return guard_bash.decide(command, {'env': env})

    def test_permite_y_deniega(self):
        self.assertEqual(self.decide(COMMAND, ON), ('allow', ''))
        kind, reason = self.decide(COMMAND, ON, github(labels=[{'name': m.LABEL}]))
        self.assertEqual(kind, 'deny')
        self.assertIn(m.LABEL, reason)

    def test_sin_interruptor_sigue_denegado(self):
        kind, reason = self.decide(COMMAND, {})
        self.assertEqual(kind, 'deny')
        self.assertIn('B5', reason)

    def test_el_interruptor_no_abre_otras_vias(self):
        for command in ('gh pr merge 12 --rebase', f'{COMMAND} --admin', f'{COMMAND}; echo ok',
                        'gh pr review 12 --approve', 'gh api -X PUT repos/o/r/pulls/12/merge',
                        "gh api graphql -f query='mutation{enqueuePullRequest(input:{pullRequestId:\"x\"}){clientMutationId}}'",
                        'gh pr -R o/r merge 12 --rebase', 'gh pr --repo o/r review 12 --approve',
                        f'gh label edit {m.LABEL} --name otra', f'gh label delete {m.LABEL} --yes'):
            with self.subTest(command=command):
                self.assertEqual(self.decide(command, ON)[0], 'deny')

    def test_nombrar_la_etiqueta_se_permite(self):
        for command in (f'gh pr edit 12 --add-label {m.LABEL}', f'gh pr edit 12 --add-label {m.LABEL} --remove-label bug',
                        f'gh pr comment 12 --body "Puse {m.LABEL} porque borra filas (ON DELETE CASCADE)"',
                        f'gh label create {m.LABEL}', 'gh pr -R o/r view 12'):
            with self.subTest(command=command):
                self.assertEqual(self.decide(command, {})[0], 'allow')


if __name__ == '__main__':
    unittest.main()
