"""Políticas de integración contra objetos y commits Git reales, sin mocks."""
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
import merge_group  # noqa: E402

CANON = 'docs/linea-base/Contrato con espacios_V1.md'


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = pathlib.Path(self.tmp.name)
        self.git('init', '-q')
        self.git('config', 'user.name', 'Test')
        self.git('config', 'user.email', 'test@liboxapp.com')
        for path, content in {CANON: 'canon', 'src/app/page.tsx': 'page',
                              'package.json': '{}',
                              'README.md': 'readme'}.items():
            self.write(path, content)
        self.base = self.commit()

    def git(self, *args):
        return subprocess.check_output(['git', *args], cwd=self.root).decode().strip()

    def write(self, path, content):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content)

    def commit(self, message='docs: cambio de prueba'):
        self.git('add', '-A')
        self.git('commit', '-qm', message, '--allow-empty')
        return self.git('rev-parse', 'HEAD')

    def check(self, expected, script='check_protected_paths.py', head=None,
              author='DianCotrina'):
        path = SCRIPTS / script
        self.assertTrue(path.is_file(), 'Falta implementar ' + script)
        env = {k: v for k, v in os.environ.items() if k != 'PR_AUTHOR'}
        if author is not None:
            env['PR_AUTHOR'] = author
        result = subprocess.run([sys.executable, str(path), '--base', self.base,
                                 '--head', head or self.commit()], cwd=self.root,
                                capture_output=True, text=True,
                                env=env)
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        return result

    def test_docs_change_and_new_version_allowed(self):
        self.write('README.md', 'new')
        self.write('docs/linea-base/Contrato_V2.md', 'new version')
        self.check(0)

    def test_canon_modification_denied(self):
        self.write(CANON, 'changed')
        self.check(1)

    def test_canon_deletion_denied(self):
        (self.root / CANON).unlink()
        self.check(1)

    def test_canon_archived_unchanged_allowed(self):
        content = (self.root / CANON).read_text()
        (self.root / CANON).unlink()
        self.write('docs/archive/Contrato_V1.md', content)
        self.check(0)

    def test_canon_archived_modified_denied(self):
        (self.root / CANON).unlink()
        self.write('docs/archive/Contrato_V1.md', 'changed')
        self.check(1)

    def test_canon_renamed_within_baseline_denied(self):
        (self.root / CANON).rename(self.root / 'docs/linea-base/Otro_V1.md')
        self.check(1)

    def test_canon_mode_change_denied(self):
        (self.root / CANON).chmod(0o755)
        self.check(1)

    def test_canon_with_newline_filename_denied(self):
        path = 'docs/linea-base/Contrato\n_V1.md'
        self.write(path, 'canon')
        self.base = self.commit()
        self.write(path, 'changed')
        result = self.check(1)
        self.assertEqual(len(result.stdout.splitlines()), 1)

    def test_canon_symlink_replacement_denied(self):
        (self.root / CANON).unlink()
        (self.root / CANON).symlink_to('../../README.md')
        self.check(1)

    RESERVED = ['src/app/page.tsx', 'backend/main.go', 'package.json', 'nuevo/modulo.go',
                'CLAUDE.md', '.claude/rules/src-congelado.md', '.github/workflows/hooks.yml',
                'scripts/ci/check_protected_paths.py', 'docs.py', 'AGENTS.md', 'verify_corpus.py',
                'scripts/hooks/guard_edit.py', '.claude/settings.json', 'docs/CLAUDE.md',
                'docs/equipo/agents.md', 'docs/.claude/skills/x/SKILL.md', 'docs/esquema.sql',
                'docs/.markdownlint-cli2.cjs', 'docs/linea-base/Nuevo_V2.md']

    def test_owner_changes_code_but_not_canon(self):
        for path in self.RESERVED:
            self.write(path, 'changed')
        self.check(0)
        self.write(CANON, 'changed')
        self.check(1)

    def test_others_cannot_change_reserved_paths(self):
        for path in self.RESERVED:
            with self.subTest(path=path):
                self.git('reset', '-q', '--hard', self.base)
                self.write(path, 'changed')
                self.assertIn('solo Diego', self.check(1, author='otra-persona').stdout)

    def test_others_cannot_delete_or_move_code(self):
        (self.root / 'package.json').unlink()
        self.check(1, author='otra-persona')
        self.git('reset', '-q', '--hard', self.base)
        (self.root / 'docs').mkdir(exist_ok=True)
        (self.root / 'src/app/page.tsx').rename(self.root / 'docs/page.tsx')
        self.check(1, author='otra-persona')

    def test_others_cannot_disguise_links_as_documents(self):
        self.write('docs/otra.md', 'x')
        (self.root / 'docs/guia.md').symlink_to('../package.json')
        self.assertIn('guia.md', self.check(1, author='otra-persona').stdout)

    def test_a_branch_behind_is_told_to_rebase(self):
        start = self.base
        self.write('src/app/page.tsx', 'avance de main')
        self.base = self.commit()
        self.git('checkout', '-q', '-b', 'atrasada', start)
        self.write('docs/nota.md', 'nota')
        self.assertIn('atrasada', self.check(1, author='otra-persona').stdout)
        self.git('checkout', '-q', '-b', 'al-dia', self.base)
        self.write('src/app/page.tsx', 'cambio ajeno')
        self.assertNotIn('atrasada', self.check(1, author='otra-persona').stdout)

    def test_others_can_change_documents_and_releases(self):
        for path in ['docs/equipo/guia.md', 'docs/equipo/captura.png', 'README.md', 'CHANGELOG.md', '.release-please-manifest.json']:
            self.write(path, 'changed')
        self.check(0, author='otra-persona')
        self.write(CANON, 'changed')
        self.check(1, author='otra-persona')

    def test_unknown_author_is_not_the_owner(self):
        self.write('src/app/page.tsx', 'changed')
        head = self.commit()
        for author in [None, '', 'diancotrina', 'DianCotrina ']:
            with self.subTest(author=author):
                self.check(1, head=head, author=author)

    def test_invalid_revision_fails_closed(self):
        self.check(2, head='0' * 40)

    def test_human_coauthor_allowed(self):
        head = self.commit('docs: prueba\n\nCo-Authored-By: Ana <ana@liboxapp.com>')
        self.check(0, 'check_commit_messages.py', head)

    def test_ai_attribution_denied_without_echoing_message(self):
        for trailer in ['Co-Authored-By: Claude Opus <test@example.com>',
                        'co-authored-by: OpenAI Codex <test@example.com>',
                        'Co-Authored-By: helper[bot] <test@example.com>',
                        'Co-Authored-By: Test <noreply@anthropic.com>',
                        'Generated with Claude Code', 'Generated with Codex']:
            with self.subTest(trailer=trailer):
                self.git('reset', '--hard', self.base)
                head = self.commit('docs: prueba\n\n' + trailer + '\nSECRET_SENTINEL')
                result = self.check(1, 'check_commit_messages.py', head)
                self.assertNotIn('SECRET_SENTINEL', result.stdout + result.stderr)

    def test_commit_policy_invalid_revision_fails_closed(self):
        self.check(2, 'check_commit_messages.py', '0' * 40)


    def group(self, head, author='otra-persona', number=7, base=None, ref=None, target='main'):
        """Lo que decide la cola: identifica el PR del grupo para evaluarlo con su base y su autor."""
        def gh(args):
            self.assertEqual(args, ['api', 'repos/liboxapp/libox/pulls/' + str(number)])
            return json.dumps({'number': 7, 'user': {'login': author}, 'base': {'ref': target}})

        cwd = os.getcwd()
        os.chdir(self.root)
        try:
            return merge_group.resolve(
                ref or f'refs/heads/gh-readonly-queue/main/pr-{number}-{base or self.base}',
                head, 'liboxapp/libox', gh)
        finally:
            os.chdir(cwd)

    def test_others_cannot_touch_code_and_undo_it(self):
        """El resultado es limpio, pero el rebase aplica los commits uno a uno sobre otro main."""
        start = self.base
        self.write('package.json', '{"v": 2}')
        self.commit()
        self.write('package.json', '{}')
        self.write('docs/nota.md', 'nota')
        head = self.commit()
        self.assertIn('package.json', self.check(1, head=head, author='otra-persona').stdout)
        self.check(0, head=head)
        # El renombre de un documento a una ruta reservada, deshecho después.
        self.git('reset', '-q', '--hard', start)
        self.write('docs/nota.md', 'nota')
        self.base = self.commit()
        (self.root / 'docs/nota.md').rename(self.root / 'src/app/nota.ts')
        self.commit()
        (self.root / 'src/app/nota.ts').unlink()
        self.write('docs/nota.md', 'nota')
        self.assertIn('nota.ts', self.check(1, author='otra-persona').stdout)

    def test_others_cannot_hide_a_change_between_commits(self):
        self.write('docs/uno.md', 'uno')
        self.commit()
        for change, undo in [(lambda: self.write('nuevo.go', 'x'), lambda: (self.root / 'nuevo.go').unlink()),
                             (lambda: (self.root / 'docs/uno.md').chmod(0o755),
                              lambda: (self.root / 'docs/uno.md').chmod(0o644))]:
            change()
            middle = self.commit()
            undo()
            self.commit()
            self.write('docs/uno.md', 'dos')
            head = self.commit()
            for author in ['otra-persona', 'github-actions[bot]', '', None]:
                with self.subTest(author=author):
                    self.assertIn(middle[:12], self.check(1, head=head, author=author).stdout)
            self.git('reset', '-q', '--hard', middle + '~1')

    def test_others_cannot_bring_merges(self):
        """El rebase los descarta, pero lo que dejaban puesto decide dónde cae el commit siguiente."""
        self.git('checkout', '-q', '-b', 'documentos')
        self.write('docs/uno.md', 'uno')
        self.commit()
        self.git('checkout', '-q', '-b', 'principal', self.base)
        self.write('src/app/page.tsx', 'avance de main')
        self.base = self.commit()
        self.git('checkout', '-q', 'documentos')
        self.git('merge', '-q', '--no-edit', 'principal')
        self.write('docs/dos.md', 'dos')
        head = self.commit()
        self.assertIn('no lleva merges', self.check(1, head=head, author='otra-persona').stdout)
        self.check(0, head=head)

    def test_queue_sees_what_the_pull_request_check_could_not(self):
        """main movió el documento a una ruta reservada y el rebase lleva allí el cambio del PR."""
        text = '\n'.join('línea ' + str(n) for n in range(20))
        self.write('docs/nota.md', text)
        self.base = start = self.commit()
        self.git('checkout', '-q', '-b', 'ajena')
        self.write('docs/nota.md', text + '\nmás')
        change = self.commit()
        self.check(0, head=change, author='otra-persona')
        self.git('checkout', '-q', '-b', 'principal', start)
        (self.root / 'docs/nota.md').rename(self.root / 'src/app/nota.md')
        self.base = self.commit()
        self.git('cherry-pick', change)
        head = self.git('rev-parse', 'HEAD')
        base, author = self.group(head)
        self.assertEqual((base, author), (self.base, 'otra-persona'))
        self.assertIn('src/app/nota.md', self.check(1, head=head, author=author).stdout)

    def test_queue_group_of_the_owner_and_of_others(self):
        self.write('src/app/page.tsx', 'changed')
        head = self.commit()
        for login, expected in [('DianCotrina', 0), ('otra-persona', 1), ('github-actions[bot]', 1)]:
            with self.subTest(author=login):
                base, author = self.group(head, author=login)
                self.assertEqual(base, self.base)
                self.check(expected, head=head, author=author)

    def test_queue_group_fails_closed(self):
        head = self.commit()
        foreign = self.git('commit-tree', '-m', 'docs: ajeno', head + '^{tree}')
        queue = 'refs/heads/gh-readonly-queue/main/pr-'
        for case in [{'ref': 'refs/heads/main'}, {'ref': queue + '7'}, {'ref': queue + '7-abc'},
                     {'ref': queue + '0-' + self.base}, {'ref': queue + '7-' + self.base + '\n'},
                     {'ref': 'refs/heads/gh-readonly-queue/otra/pr-7-' + self.base},
                     {'base': foreign}, {'base': head}, {'base': '0' * 40}, {'number': 8},
                     {'target': 'otra'}, {'author': ''}, {'author': 'x\nauthor=DianCotrina'}]:
            with self.subTest(**case):
                with self.assertRaises((ValueError, subprocess.CalledProcessError)):
                    self.group(head, **case)

    def test_queue_group_command_prints_what_the_workflow_reads(self):
        head = self.commit()
        fake = self.root / 'bin' / 'gh'
        fake.parent.mkdir()
        fake.write_text('#!/bin/sh\necho \'{"number": 7, "user": {"login": "ana"}, "base": {"ref": "main"}}\'\n')
        fake.chmod(0o755)
        env = dict(os.environ, GITHUB_REPOSITORY='liboxapp/libox',
                   PATH=str(fake.parent) + os.pathsep + os.environ['PATH'])
        for ref, code, output in [('gh-readonly-queue/main/pr-7-' + self.base, 0,
                                   'base=' + self.base + '\nauthor=ana\n'), ('main', 2, '')]:
            result = subprocess.run([sys.executable, str(SCRIPTS / 'merge_group.py'), '--head-ref',
                                     'refs/heads/' + ref, '--head', head], cwd=self.root,
                                    capture_output=True, text=True, env=env)
            self.assertEqual((result.returncode, result.stdout), (code, output), result.stderr)


WORKFLOWS = SCRIPTS.parents[1] / '.github' / 'workflows'
RUNS_ON = re.compile(r'^\s*-?\s*runs-on:\s*(.*?)\s*(?:#.*)?$')
PINNED_RUNNER = re.compile(r'^ubuntu-\d{2}\.\d{2}$')
USES = re.compile(r'^\s*-?\s*uses:\s*([\w.-]+/[\w./-]+)@(\S+)')
FULL_SHA = re.compile(r'^[0-9a-f]{40}$')
DEPENDENCIES = SCRIPTS.parents[1] / 'docs' / 'equipo' / 'dependencias-harness.md'


class WorkflowPolicyTests(unittest.TestCase):
    def test_policy_receives_the_author_of_the_pull_request(self):
        """Sin este dato, el control rechazaría también los PR de Diego."""
        text = (WORKFLOWS / 'protected-paths.yml').read_text(encoding='utf-8')
        step = text[text.index('Evaluar política de la base'):]
        self.assertIn('PR_AUTHOR: ${{ github.event.pull_request.user.login }}', step)

    def test_policy_runs_the_script_of_main_and_only_for_main(self):
        """Contra otra rama decidiría el script de esa rama y dejaría su resultado en el mismo commit."""
        text = (WORKFLOWS / 'protected-paths.yml').read_text(encoding='utf-8')
        self.assertIn('\non:\n  pull_request_target:\n    branches: [main]\n', text)
        self.assertNotIn('\n  pull_request:', text)
        self.assertIn('ref: ${{ github.event.pull_request.base.sha }}', text)

    def test_required_checks_also_report_in_the_merge_queue(self):
        """Sin `merge_group`, el check no llega y la cola no integra nada."""
        for name in ['app', 'commitlint', 'docs', 'hooks', 'verify-corpus', 'merge-queue-policy']:
            with self.subTest(workflow=name):
                text = (WORKFLOWS / (name + '.yml')).read_text(encoding='utf-8')
                self.assertRegex(text[:text.index('\njobs:\n')], r'\n  merge_group:\n(?!    )')
                # Un trabajo omitido cuenta como superado.
                self.assertNotRegex(text, r'\n    (?:if|continue-on-error):|github\.event_name')

    def test_queue_policy_is_the_one_of_the_pull_request(self):
        """Mismos checks, misma descarga y misma evaluación; solo cambia de dónde salen los datos."""
        policy, queue = [(WORKFLOWS / name).read_text(encoding='utf-8')
                         for name in ('protected-paths.yml', 'merge-queue-policy.yml')]
        self.assertNotIn('\n  merge_group:', policy)  # la política de Actions no lo admite en ese archivo
        self.assertNotRegex(policy, r'\bif:|continue-on-error|\|\||DianCotrina')
        self.assertEqual(re.findall(r'- check: (\S+)\n\s+script: (\S+)', policy),
                         [('protected-paths', 'check_protected_paths.py'), ('commit-policy', 'check_commit_messages.py')])
        self.assertTrue(policy.endswith(
            '        run: python3 "scripts/ci/$POLICY_SCRIPT" --base "$BASE_SHA" --head "$HEAD_SHA"\n'))
        only_main = policy[policy.index('      # En un PR apilado'):policy.index('      - uses: actions/checkout')]
        self.assertIn('BASE_REF: ${{ github.event.pull_request.base.ref }}\n        run: test "$BASE_REF" = main\n', only_main)
        policy = policy.replace(only_main, '')
        for old, new in [
                ('  contents: read\n', '  contents: read\n  pull-requests: read\n'),
                ('github.event.pull_request.head.sha', 'github.event.merge_group.head_sha'),
                ('github.event.pull_request.user.login', 'steps.group.outputs.author'),
                ('BASE_SHA: ${{ github.event.pull_request.base.sha }}', 'BASE_SHA: ${{ steps.group.outputs.base }}'),
                ('ref: ${{ github.event.pull_request.base.sha }}', 'ref: ${{ github.event.merge_group.base_ref }}'),
                ('          PR_NUMBER: ${{ github.event.pull_request.number }}\n', ''),
                ('"refs/pull/$PR_NUMBER/head"', '"$HEAD_SHA"'),
                ('Descargar objetos del PR', 'Descargar objetos del grupo'),
                ('      - name: Evaluar', '''      - name: Identificar el PR del grupo
        id: group
        env:
          GH_TOKEN: ${{ github.token }}
          HEAD_REF: ${{ github.event.merge_group.head_ref }}
          HEAD_SHA: ${{ github.event.merge_group.head_sha }}
        run: python3 scripts/ci/merge_group.py --head-ref "$HEAD_REF" --head "$HEAD_SHA" >> "$GITHUB_OUTPUT"
      - name: Evaluar''')]:
            self.assertIn(old, policy)
            policy = policy.replace(old, new)
        queue = re.sub(r'\n      # Los guiones salen.*', '', queue)
        self.assertEqual(policy[policy.index('\npermissions:'):], queue[queue.index('\npermissions:'):])

    def test_commitlint_step_checks_every_author(self):
        text = (WORKFLOWS / 'commitlint.yml').read_text(encoding='utf-8')
        for line in ['  commitlint:\n    runs-on',
                     'BASE_SHA: ${{ github.event.merge_group.base_sha || github.event.pull_request.base.sha }}\n',
                     'HEAD_SHA: ${{ github.event.merge_group.head_sha || github.event.pull_request.head.sha }}\n',
                     '        run: python3 scripts/ci/check_commit_messages.py --base "$BASE_SHA" --head "$HEAD_SHA"\n']:
            self.assertIn(line, text)
        step = text[text.index('Correos de autor'):]
        step = step[step.index('run: |\n') + 7:step.index('      - name:')]
        with tempfile.TemporaryDirectory() as root:
            def git(*args):
                return subprocess.check_output(['git', *args], cwd=root).decode().strip()
            git('init', '-q')
            commits = []
            for email in ['a@liboxapp.com', 'b@liboxapp.com', 'x@example.com', 'c@liboxapp.com', '1+r[bot]@users.noreply.github.com']:
                git('-c', 'user.name=Test', '-c', 'user.email=' + email, 'commit', '-qm', 'x', '--allow-empty')
                commits.append(git('rev-parse', 'HEAD'))
            for base, head, ok in [(0, 1, True), (3, 4, True), (0, 3, False), (1, 1, False)]:
                with self.subTest(base=base, head=head):
                    result = subprocess.run(['bash', '-e', '-c', step], cwd=root, capture_output=True, env=dict(
                        os.environ, BASE_SHA=commits[base], HEAD_SHA=commits[head]))
                    self.assertEqual(result.returncode == 0, ok, result.stdout)

    def test_workflows_pin_runner_images(self):
        """Todo runs-on fija la imagen ubuntu-NN.NN: ni -latest ni expresiones."""
        files = sorted(WORKFLOWS.glob('*.yml'))
        self.assertTrue(files, 'No hay workflows en ' + str(WORKFLOWS))
        for path in files:
            lines = path.read_text(encoding='utf-8').splitlines()
            for number, line in enumerate(lines, 1):
                match = RUNS_ON.match(line)
                if not match:
                    continue
                value = match.group(1).strip('"\'')
                with self.subTest(workflow=path.name, line=number):
                    self.assertRegex(value, PINNED_RUNNER,
                                     'runs-on debe fijar la imagen (ubuntu-NN.NN)')

    def test_actions_are_pinned_and_documented(self):
        """Toda action fija un SHA completo y ese SHA figura en el manual de dependencias."""
        manual = DEPENDENCIES.read_text(encoding='utf-8')
        seen = 0
        for path in sorted(WORKFLOWS.glob('*.yml')):
            lines = path.read_text(encoding='utf-8').splitlines()
            for number, line in enumerate(lines, 1):
                match = USES.match(line)
                if not match:
                    continue
                seen += 1
                action, ref = match.groups()
                with self.subTest(workflow=path.name, line=number, action=action):
                    self.assertRegex(ref, FULL_SHA, 'uses debe fijar el SHA completo')
                    self.assertTrue('`' + ref + '`' in manual,
                                    action + ' no figura con ese SHA en dependencias-harness.md')
        self.assertTrue(seen, 'No hay ningún uses en ' + str(WORKFLOWS))


if __name__ == '__main__':
    unittest.main()
