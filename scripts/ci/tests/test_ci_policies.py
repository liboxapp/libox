"""Políticas de integración contra objetos y commits Git reales, sin mocks."""
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = pathlib.Path(__file__).resolve().parents[1]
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
