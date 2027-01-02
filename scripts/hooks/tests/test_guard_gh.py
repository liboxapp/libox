"""Tests de B5: las otras formas de integrar o aprobar que se reconocen en el texto de la orden."""
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import guard_bash  # noqa: E402
import guard_merge  # noqa: E402

ON = {guard_merge.SWITCH: '1'}
MUTATION = 'mutation{enqueuePullRequest(input:{pullRequestId:"x"}){clientMutationId}}'
QUERY = 'query($n:Int!){repository(owner:"o",name:"r"){pullRequest(number:$n){id}}}'


class Vias(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / 'merge.graphql').write_text(MUTATION)
        (self.root / 'read.graphql').write_text(QUERY)
        (self.root / 'review.graphql').write_text('mutation($e:E!){submitPullRequestReview(input:{event:$e}){id}}')
        (self.root / 'approve.json').write_text('{"event": "APPROVE"}')
        (self.root / 'comment.json').write_text('{"event": "COMMENT", "body": "ok"}')

    def decide(self, command):
        return guard_bash.decide(command, {'env': ON, 'root': str(self.root)})

    def denied(self, *commands):
        for command in commands:
            with self.subTest(command=command):
                kind, reason = self.decide(command)
                self.assertEqual(kind, 'deny')
                self.assertIn('B5', reason)

    def allowed(self, *commands):
        for command in commands:
            with self.subTest(command=command):
                self.assertEqual(self.decide(command), ('allow', ''))

    # --- Opciones de gh antes de la acción ---
    def test_repositorio_en_cualquier_sitio(self):
        self.denied('gh -R o/r pr merge 12 --rebase', 'gh --repo o/r pr merge 12', 'gh --repo=o/r pr merge 12',
                    'gh pr --repo=o/r merge 12', 'gh pr -Ro/r merge 12', 'gh pr -R=o/r merge 12',
                    'gh -R o/r pr review 12 --approve', f'gh -R o/r label delete {guard_merge.LABEL}')

    def test_otras_opciones_antes_de_la_accion(self):
        self.denied('gh pr --rebase=true merge 12', 'gh pr --approve=true review 12')

    def test_redireccion_en_medio(self):
        self.denied('gh pr >/dev/null merge 12', 'gh pr 2>/dev/null merge 12', '>/dev/null gh pr merge 12')

    def test_pila(self):
        self.denied('gh stack merge 12 --yes', 'gh extension exec stack merge 12', 'gh ext exec stack merge')
        self.allowed('gh stack view', 'gh stack sync')

    def test_alias(self):
        self.denied("gh alias set intg 'pr merge'", 'gh alias set m pr', 'gh alias import f.yml',
                    "gh alias set --shell x 'gh pr merge 12'")
        self.allowed('gh alias list', 'gh alias delete intg')

    # --- Aprobar ---
    def test_aprobar(self):
        self.denied('gh pr review 12 --approve=true', 'gh pr review 12 -ab ok', 'gh pr review 12 -abok',
                    'gh pr review 12 -a=true', 'gh pr review -a 12')
        self.allowed('gh pr review 12 --approve=false --comment -b x', 'gh pr review 12 -cb a',
                     'gh pr review 12 -ba', 'gh pr review 12 --request-changes -b "falta --approve"')

    def test_aprobar_por_graphql(self):
        self.denied("gh api graphql -f query='mutation{addPullRequestReview(input:{event:APPROVE}){clientMutationId}}'",
                    "gh api graphql -f query='mutation($e:PullRequestReviewEvent){submitPullRequestReview(input:{event:$e})"
                    "{clientMutationId}}' -f e=APPROVE")
        self.allowed("gh api graphql -f query='{repository(owner:\"o\",name:\"r\"){pullRequest(number:1)"
                     "{reviews(states:APPROVED,first:5){nodes{id}}}}}'")

    # --- Envueltas ---
    def test_grupos_y_sustituciones(self):
        self.denied('(gh pr merge 12)', '( cd x; gh pr merge 12 )', 'x=$(gh pr merge 12)', 'echo "$(gh pr merge 12)"',
                    'echo "a $(echo "$(gh pr merge 12)") b"', '`gh pr merge 12`', 'echo "`gh pr merge 12`"',
                    'cat <(gh pr merge 12)', 'f(){ gh pr merge 12; }; f', 'a=(gh pr merge 12); "${a[@]}"',
                    "case x in x) (gh pr merge 12);; esac")

    def test_dentro_de_otro_interprete(self):
        self.denied("bash -c 'gh pr merge 12'", "sh -lc 'cd x && gh pr merge 12'", '/bin/zsh -c "gh pr merge 12"',
                    "env A=1 bash -o pipefail -c 'gh pr merge 12'", "eval 'gh pr merge 12'", 'eval gh pr "merge 12"',
                    """bash -c "sh -c 'gh pr merge 12'" """, "bash <<< 'gh pr merge 12'",
                    "echo 12 | xargs -I{} sh -c 'gh pr merge {}'", "bash -c '(gh pr merge 12)'",
                    "bash <<'EOF'\n(gh pr merge 12)\nEOF")

    def test_linea_partida(self):
        self.denied('gh pr \\\n merge 12', 'gh pr \\\nmerge 12', 'gh \\\n  pr \\\n  merge 12', 'gh pr mer\\\nge 12')

    def test_comillas_ansi(self):
        self.denied("gh pr $'merge' 12")

    def test_almohadilla_que_no_es_comentario(self):
        self.denied('echo a#b; gh pr merge 12', "echo ok # it's\n(gh pr merge 12)")

    def test_heredoc_que_el_shell_expande(self):
        self.denied('cat <<EOF\n$(gh pr merge 12)\nEOF', "cat <<'EOF'\nit's\nEOF\n(gh pr merge 12)")

    def test_texto_que_el_shell_no_ejecuta(self):
        self.allowed("git log --grep 'usa `gh pr merge 12`'", "echo 'x $(gh pr merge 12)'", r'echo "\$(gh pr merge 12)"',
                     r'gh pr comment 12 --body "usa \`gh pr merge 12\`"', "echo ok # (gh pr merge 12)",
                     'gh pr create --title x --body "$(cat <<\'EOF\'\nAhora `gh pr merge <n>` lo decide el guard; '
                     "it's (gh pr merge).\nEOF\n)\"",
                     "gh pr create --title x --body 'bash -c \"gh pr merge 12\"'",
                     'n=$(gh pr view 12 --json number -q .number); echo "$n"', 'for n in $(gh pr list); do echo "$n"; done',
                     "bash -c 'gh pr view 12'", 'gh pr list --search merge', 'gh pr view merge', 'gh pr -R o/r list')

    # --- gh api ---
    def test_ruta_disimulada(self):
        self.denied('gh api -X PUT repos/o/r/pulls/12//merge', 'gh api -X PUT repos/o/r/pulls/12/merg%65',
                    'gh api -X PUT repos/o/r/pulls/12/./merge', 'gh api -X PUT repos/o/r/pulls%2F12%2Fmerge',
                    'gh -R o/r api -X PUT repos/o/r/pulls/12/merge', 'gh api repos/o/r/pulls/12//reviews -f event=APPROVE',
                    'gh api -X PUT "repos/o/r/pulls/$(cat n)/merge"')

    def test_consulta_en_un_archivo(self):
        self.denied('gh api graphql --input merge.graphql', 'gh api graphql --input=merge.graphql',
                    'gh api graphql -F query=@merge.graphql', 'gh api graphql -Fquery=@merge.graphql',
                    'gh api graphql --field query=@merge.graphql', 'gh api /graphql --input merge.graphql',
                    'gh api https://api.github.com/graphql --input merge.graphql',
                    'gh api graphql --input - < merge.graphql')
        self.allowed('gh api graphql --input read.graphql', 'gh api graphql -F query=@read.graphql -F n=12',
                     'gh api graphql --input - < read.graphql')

    def test_consulta_que_no_se_ve(self):
        self.denied('gh api graphql --input no-existe', 'cat q | gh api graphql --input -', 'gh api graphql -F query=@-',
                    'gh api graphql -f query="$(cat merge.graphql)"', 'gh api graphql -f query="`cat merge.graphql`"',
                    'Q=$(cat merge.graphql); gh api graphql -f query="$Q"', 'gh api graphql -f query=$Q',
                    'gh api graphql --input <(cat merge.graphql)')
        self.assertIn('archivo', self.decide('gh api graphql --input no-existe')[1])

    def test_consulta_en_un_heredoc(self):
        self.denied(f"gh api graphql -F query=@- <<'EOF'\n{MUTATION}\nEOF", f"gh api graphql --input - <<< '{MUTATION}'")
        self.allowed(f"gh api graphql -F query=@- -F n=1 <<'EOF'\n{QUERY}\nEOF")

    def test_consulta_en_una_variable(self):
        self.denied(f"Q='{MUTATION}'; gh api graphql -f query=\"$Q\"")
        self.allowed(f"Q='{QUERY}'; gh api graphql -f query=\"$Q\" -F n=1", f"gh api graphql -F n=12 -f query='{QUERY}'",
                     'gh api graphql -f query="{repository(owner:\\"o\\",name:\\"r\\"){pullRequest(number:$(cat n)){id}}}"')

    def test_aprobacion_en_un_archivo(self):
        self.denied('gh api repos/o/r/pulls/12/reviews --input approve.json',
                    'gh api repos/o/r/pulls/12/reviews --input no-existe', 'gh api repos/o/r/pulls/12/reviews -f event="$E"',
                    'gh api repos/o/r/pulls/12/reviews -F event=@f', 'gh api repos/o/r/pulls/12/reviews -f event=$(cat f)')
        self.allowed('gh api repos/o/r/pulls/12/reviews --input comment.json',
                     'gh api repos/o/r/pulls/12/reviews -f event=COMMENT -F body=@nota.md',
                     'gh api repos/o/r/pulls/12/reviews --jq \'.[] | select(.state == "APPROVED")\'',
                     'gh api repos/o/r/issues/12/comments --input no-existe')

    def test_orden_de_los_campos(self):
        self.denied('gh api -f event=APPROVE repos/o/r/pulls/12/reviews',
                    'gh api --method POST --field event=APPROVE repos/o/r/pulls/12%2Freviews',
                    'gh api graphql -f e=APPROVE -F query=@review.graphql',
                    "gh api graphql -f query='mutation{\naddPullRequestReview(input:{\nevent:APPROVE})\n{clientMutationId}}'")

    def test_valor_hecho_de_variables(self):
        self.denied('gh api graphql -f query="$Q $F"', 'gh api graphql -f query="$Q "', 'gh api graphql -f query="${Q:-x}"',
                    "gh api 'graphql?x=1' --input merge.graphql", 'gh api graphql/ --input merge.graphql',
                    'E=APPROVE; gh api repos/o/r/pulls/12/reviews -f event=$E')
        self.allowed('E=COMMENT; gh api repos/o/r/pulls/12/reviews -f event=$E')

    def test_consulta_en_cat_con_heredoc(self):
        for command in ("gh api graphql -F n=1 -f query=\"$(cat <<'EOF'\n%s\nEOF\n)\"",
                        "Q=$(cat <<'EOF'\n%s\nEOF\n); gh api graphql -F n=1 -f query=\"$Q\"",
                        "read -r -d '' Q <<'EOF'\n%s\nEOF\ngh api graphql -F n=1 -f query=\"$Q\"",
                        "gh api graphql --input - <<EOF\n%s\nEOF"):
            self.denied(command % MUTATION)
            self.allowed(command % QUERY)

    # --- Formas del heredoc y de las comillas ---
    def test_heredoc_para_un_shell(self):
        for head in ("bash <<'EOF'", "bash<<'EOF'", '/bin/bash <<EOF', 'bash <<"EOF"', r'bash <<\EOF', "cat <<'EOF' | bash",
                     "cat <<'A' | bash -s <<'EOF'\nA"):
            self.denied(head + '\n(gh pr merge 12)\nEOF')
        self.denied("bash <<-'EOF'\n\t(gh pr merge 12)\n\tEOF", 'cat <<EOF\n\\"$(gh pr merge 12)\\"\nEOF',
                    "cat <<-'EOF'\n\tit's\n\tEOF\n(gh pr merge 12)", 'cat <<"EOF"\nit\'s\nEOF\n(gh pr merge 12)')

    def test_nombrar_bash_no_hace_codigo_la_prosa(self):
        body = " --body-file - <<'EOF'\nAhora `gh pr merge NUM` lo decide el guard.\nEOF"
        self.allowed("gh pr create --title 'El guard de bash en B5'" + body, 'bash x.sh && gh pr comment 12' + body,
                     'bash x.sh\ngh pr comment 12' + body)

    def test_comillas_y_grupos_anidados(self):
        self.denied('echo "$(echo ")")"; (gh pr merge 12)', "(gh pr merge 12)\necho 'sin cerrar",
                    "gh pr review 12 --body '<' -a", 'gh pr view 1 gh pr merge 12')

    def test_nombre_de_gh(self):
        self.denied('/opt/homebrew/bin/gh pr merge 12', 'GH pr merge 12', 'gh pr --rebase merge 12',
                    'gh extensions exec stack merge 12')

    def test_aprobar_con_opciones_juntas(self):
        self.denied('gh pr review 12 -ca', 'gh pr review 12 -ra', "gh pr review 12 -ab'uno\ndos'")

    def test_cuerpos_que_son_datos(self):
        for mark in ("<< 'EOF'", r'<<\EOF', '<<"EOF"'):
            self.allowed(f'cat {mark}\nusa `gh pr merge NUM`\nEOF')
            self.denied(f"cat {mark}\nit's\nEOF\n(gh pr merge 12)")
        self.denied("cat <<'A' <<'B'\nx\nA\nit's\nB\n(gh pr merge 12)", 'cat <<EOF\n" it\'s $(gh pr merge 12)\nEOF',
                    "bash -c '(gh pr merge 12)'\necho \"sin cerrar")

    def test_mezcla_de_opciones(self):
        self.denied('gh pr &>/dev/null merge 12', 'gh pr --rebase=true -R o/r merge 12', 'gh pr -Ro/r -R o/r merge 12')

    def test_lectura_de_la_entrada(self):
        self.denied('Q=x; gh api graphql -f query="$Q $F"', 'gh api graphql --input; (gh pr merge 12)')
        self.allowed(f"gh api graphql --input - <<< '{QUERY}'", f"Q='{QUERY}'; gh api graphql -f query=\"$Q\" | grep APPROVE")
        with mock.patch.dict(os.environ, HOME=str(self.root)):
            self.allowed('gh api graphql --input ~/read.graphql')

    def test_ruta_que_solo_casa_sin_decodificar(self):
        self.denied('gh api -X PUT repos/o/r/pulls/12%20/merge', 'gh api -X PUT repos/o/r/pulls/12%2F1/merge',
                    'gh api repos/o/r/pulls/12/reviews -f event=APPROVE%41')

    def test_sustitucion_escapada_dentro_de_otro_shell(self):
        self.denied(r'bash -c "x=\`gh pr merge 12\`"', r'bash -c "out=\"\$(gh pr merge 12 2>&1)\"; echo \"\$out\""',
                    r'eval "x=\"\$(gh pr merge 12)\""')
        self.allowed(r'bash -c "n=\$(gh pr view 12); echo \"\$n\""')

    def test_opciones_cortas_agrupadas_en_api(self):
        self.denied('gh api graphql -iF query=@merge.graphql', 'gh api graphql -if query="$(cat merge.graphql)"',
                    "gh api 'graphql#x' --input merge.graphql")
        self.allowed('gh api graphql -iF query=@read.graphql')

    def test_entrada_en_una_cadena(self):
        self.denied('gh api graphql --input - <<< "$Q"', 'gh api graphql --input - <<< "$(cat merge.graphql)"',
                    'gh api repos/o/r/pulls/12/reviews --input - <<< "$J"')
        self.allowed(f"Q='{QUERY}'; gh api graphql --input - <<< \"$Q\"", f"Q=$'{QUERY}'; gh api graphql -f query=\"$Q\"")

    def test_otros_shells(self):
        self.denied("fish -c 'gh pr merge 12'", "tcsh -c 'gh pr merge 12'", "csh -c 'gh pr merge 12'")

    # --- El resto del guard sigue decidiendo ---
    def test_un_fallo_propio_no_apaga_lo_demas(self):
        self.denied('gh pr merge 12; ' + '$(' * 5000)

    def test_un_fallo_de_otra_comprobacion_no_apaga_esta(self):
        def boom(_root):
            raise RuntimeError('git no disponible')
        context = {'env': ON, 'root': str(self.root), 'context_at': boom}
        for command in ('git push && gh pr merge 12', 'git -C; (gh pr merge 12)'):
            with self.subTest(command=command):
                self.assertEqual(guard_bash.decide(command, context)[0], 'deny')

    def test_repetir_no_lo_cuelga_ni_apaga_otros_guards(self):
        start = time.monotonic()
        self.assertIn('B2', self.decide('gh ext exec ' * 1200 + '; git push origin main')[1])
        for command in ('eval ' * 400, 'bash -c ' * 1000, 'gh api x ' + '/reviews ' * 20000, 'gh pr review 12 -' + 'a' * 20000 + 'X'):
            self.assertEqual(self.decide(command)[0], 'allow')
        self.decide('x ' * 100000)
        self.decide('a/gh ' * 6000)
        self.assertLess(time.monotonic() - start, 10)


if __name__ == '__main__':
    unittest.main()
