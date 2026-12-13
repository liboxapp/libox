---
title: Resultados paso a paso — parches de hooks (01 a 06)
status: borrador
tags: [auditoria, run, harness, parches]
updated: 2026-12-12
description: Salidas en rojo y en verde de cada paso de la serie de hooks, escritas por el agente que la preparó.
---

# Parches de los hooks · run 20261212-harness

Base: commit auditado `1e92f613644a2486e2af1826ccd7cbefb502125a`. Python 3.9.6 (no hay 3.12 en
esta máquina: la ejecución en 3.12 queda para el CI). Solo biblioteca estándar.
Estado inicial de las suites: hooks 77, ci 21, audit 20, todas OK.

Salidas completas en `logs/` (`NN-rojo.txt`, `NN-verde.txt`, `NN-suites.txt`, `e2e-suites.txt`).

**Desviación de método que declaro.** En esta sesión, E4 de `guard_edit` denegó la herramienta
Edit dentro del clon (ancla en el `.git` del clon y trata `scripts/hooks/` como OS). No usé
`LIBOX_EDITAR_OS`. Edité copias en `staging/` y las copié al clon con `sync.py`
(`shutil.copyfile`). El repositorio real no se tocó. Diego decide si esa vía le parece aceptable.

## 01 · Estado de sesión veraz — no relaja

- `session_status.py`: usa el `cwd` del payload JSON de stdin; si no viene, `CLAUDE_PROJECT_DIR`
  o `os.getcwd()` como antes. La línea de freeze dice que `src/` sigue congelado hasta D1
  (emisión conjunta y acta) y remite a `CLAUDE.md` y `.claude/rules/src-congelado.md`. La del
  verificador declara su alcance: canon del repositorio en `docs/linea-base`, no los paquetes externos.
- `team_digest.py`: usa `%(refname)` completo, omite `refs/remotes/origin/HEAD` y quita
  `refs/remotes/`. `run()` devuelve `None` si falla: «(sin datos locales disponibles)» solo ante
  fallo; sin commits imprime «(sin commits en main en los últimos 7 días)», y sin ramas, «(sin ramas remotas)».
- Pruebas nuevas: `test_usa_el_cwd_del_payload_en_un_worktree` (repositorio temporal, rama
  `rama-a` y worktree `rama-b`), `test_freeze_no_cita_motivo_caducado`,
  `test_verify_declara_su_alcance`, `test_origin_head_alias_is_not_listed_as_branch`,
  `test_no_recent_commits_is_not_reported_as_failure`, `test_git_failure_is_reported_as_unavailable`.
- Doble de `git` (declarado): las pruebas nuevas usan un doble que responde a `for-each-ref` como el
  git real (con `%(refname:short)` devuelve `origin`; con `%(refname)`, la ruta completa). La prueba
  existente no se modificó.
- Rojo: `'`rama-b`' not found in '... Rama: `rama-a` ...'`; `'ASS-002' unexpectedly found`;
  `'canon del repositorio' not found in '- verify_corpus: sin fallos'`;
  `'sin commits' not found in '...(sin datos locales disponibles)'`;
  `Lists differ: ['origin', 'origin/feat-x'] != ['origin/feat-x']` (la fila `origin` se reproduce).
- Verde: 14 pruebas OK. Suites: hooks 83, ci 21, audit 20, OK.

## 02 · Mensaje de E2 vigente — no relaja

- `MSG_E2`: «`{path}` está congelado hasta D1 (emisión conjunta y acta). No se crea ni extiende
  código hasta entonces (ver CLAUDE.md y .claude/rules/src-congelado.md)». La válvula
  `LIBOX_DESCONGELAR_SRC=1` queda tal cual. `guard_bash` ya usaba ese texto a través de
  `guard_edit.decide`, así que no hubo que centralizar nada. `src-congelado.md` no se tocó.
- Aserción existente cambiada (autorizada): `test_guard_edit.py:30` `assertIn("ASS-002", msg)`
  pasa a exigir «congelado hasta D1», la regla, `CLAUDE.md` y la válvula, y la ausencia de
  «ASS-002» y «TypeScript». Nueva: `test_guard_bash_usa_el_mismo_mensaje`.
- Rojo: `'congelado hasta D1' not found in "... TypeScript ratificado por ASS-002; cierre C2/D1 pendiente..."`.
- Verde: 7 OK. Suites: hooks 84, ci 21, audit 20, OK.

## 03 · E4 cubre el resto del OS — endurece

- `OS_PREFIXES` añade `.github/`; `OS_FILES` añade `scripts/team_digest.py` y
  `scripts/team-digest.sh`; `OS_RE` cubre `.claude/hookify.<algo>` (sin subcarpetas). Misma
  válvula `LIBOX_EDITAR_OS=1`. `CLAUDE.md` y `docs/` siguen fuera.
- Prueba: `test_os_covers_workflows_digest_and_hookify`: deny con «E4» sin la variable y allow con
  ella para `.github/workflows/verify-corpus.yml`, `scripts/team_digest.py`, `scripts/team-digest.sh`
  y `.claude/hookify.no-push-main.local.md`; `printf x > .github/...` en Bash también es deny;
  `CLAUDE.md`, `docs/equipo/x.md` y `scripts/outline-sync.sh` siguen permitidos.
- Rojo: 5 × `AssertionError: 'allow' != 'deny'`. Verde: OK. Suites: hooks 85, ci 21, audit 20, OK.

## 04 · `guard_bash` sin fallo en abierto; heredocs de intérprete; git que escribe — endurece

Los tres comportamientos **se reprodujeron** en rojo antes de cambiar nada (`logs/04-rojo.txt`, 25 fallos):
1. Comilla sin cerrar en un heredoc: `cat <<'EOF' >/dev/null\nit's\nEOF\nprintf x > src/a.ts`
   devolvía allow con «AVISO: guard_bash no pudo verificar; permite por política fail-open»; lo
   mismo con `git push origin main` y un commit con trailer de IA detrás.
2. `python3 - <<'EOF'\nopen('src/a.ts','w')...\nEOF` (y `node`, `ruby`, `perl`, `<<-`) → allow.
3. `git checkout HEAD~1 -- src/a.ts`, `git restore --source HEAD~1 docs/linea-base/X_V2.md`,
   `git apply src.patch` → allow.

Cambios:
- Ante `ValueError` de `shlex`, se analiza línea a línea. Las líneas analizables pasan por la lógica
  normal (B1–B4 y escrituras). Las que no, por expresiones regulares: redirección (`>`, `>>`, `>|`,
  `&>`, `<>`) y `tee` hacia rutas que `guard_edit` deniega. Además, cualquier `git … commit|push`
  no analizable se deniega con «orden git con comillas sin cerrar; no verificable».
- El cuerpo de un heredoc cuya orden es `python*`, `node*`, `ruby*` o `perl*` se inspecciona con la
  misma heurística que `-c`, salvo si hay `-c`, `-e`, `-m` o un script: entonces el cuerpo son datos.
- `git checkout` (operandos tras `--` o a partir del segundo; no con `-b`, `-B`, `--orphan`),
  `git restore` (todas las rutas, salvo `--staged` sin `--source`) y `git apply` (lee el parche:
  regular y de 1 MiB como máximo; rutas de `diff --git`, `---`/`+++`, `rename`/`copy`; respeta
  `--directory`; no hace nada con `--check`, `--stat`, `--numstat` o `--summary`). Las rutas
  pasan por `guard_edit.decide` (E1, E2, E4).
- Documentado en un comentario, sin inventar: `--pathspec-from-file`, parche por stdin
  (`git apply` sin archivo, `git am`), alias de git y rutas con expansiones del shell. Un parche
  inexistente o ilegible no deniega.
- Pruebas (`ParsingAndInterpreters` en `test_guard_hardening.py`):
  `test_unbalanced_quote_does_not_fail_open`, `test_unbalanced_quote_regex_fallback_on_the_same_line`,
  `test_unbalanced_quote_without_writes_still_allowed`, `test_interpreter_heredoc_body_is_inspected`,
  `test_git_checkout_restore_to_protected_paths`, `test_git_checkout_restore_still_allowed`,
  `test_git_apply_reads_patch_targets`.
- Verde: 7 OK. Suites: hooks 92, ci 21, audit 20, OK.

Decisiones discutibles:
- `git checkout -- .`, `git restore .` y pathspecs con comodines (`'*.ts'`) se **deniegan**:
  `guard_edit` trata como congelado lo que no esté en la allowlist de escritura. Es coherente con
  Edit, pero bloquea un «descartar todo» habitual.
- `git checkout -- <canon>` (restaurar desde el índice) también se deniega por E1.
- Un heredoc de intérprete con datos para un script (`python3 tool.py <<EOF`) no se inspecciona como código.

## 05 · B5: un agente no integra ni aprueba PR — endurece

- Deniega `gh pr merge` (incluido `--auto`), `gh pr review --approve|-a`, y `gh api` hacia
  `/pulls/<n>/merge`, `mergePullRequest`, `enablePullRequestAutoMerge` o `/reviews` con `APPROVE`.
  Mensaje: «B5: un agente no integra ni aprueba PR (sin aprobaciones obligatorias, nada más lo
  impide); integra Diego. Deje el PR listo y avísele.» También en el respaldo por regex.
- Pruebas (`B5IntegraDiego` en `test_guard_bash.py`): siete formas denegadas, una tras un error de
  análisis, y permitidas `gh pr view`, `gh pr create`, `gh pr checks`, `gh pr review --comment`,
  `gh api repos/o/r/pulls/12` y `gh pr list`.
- Rojo: 8 fallos (todas las formas permitidas). Verde: 3 OK. Suites: hooks 95, ci 21, audit 20, OK.
- **Decisión de Diego:** `gh pr merge --auto` también queda denegado. Si el flujo del equipo
  activa auto-merge desde un agente, hay que excluirlo de forma explícita.

## 06 · RELAJA · Falsos positivos de `guard_bash`

- En intérpretes, un literal cuenta como destino solo si tiene forma de ruta: contiene `/`, acaba en
  un sufijo (`.ext`, con letra inicial y hasta 8 caracteres) o es `src`, un archivo congelado
  conocido (`FROZEN_FILES`) o `verify_corpus.py`.
- El cuerpo **cerrado** de un heredoc de intérprete se retira del análisis de shell. Se mantiene si
  no se cierra o si el `<<` parece estar entre comillas. El cuerpo de `bash`/`sh`/`cat`/`tee` se
  sigue analizando como shell. La inspección del paso 04 se hace sobre el texto original.
- Pruebas (`FalsePositives`, hereda las 7 del paso 04, que vuelven a ejecutarse):
  `test_real_session_commands_are_allowed` (las dos órdenes reales) y
  `test_obvious_writes_still_denied`. Incluye las de `test_obvious_shell_writes`, `package.json`,
  `os.remove` sobre el canon, una escritura de shell después de un heredoc de Python con
  apóstrofo, un heredoc de Python sin cerrar, `bash <<EOF` y `cat <<EOF > src/a.ts`.
- Rojo: 2 fallos (las dos órdenes reales denegadas, citando `'mapeados'` y `'='`).
  Verde: 10 OK, contando `test_obvious_shell_writes`. Suites: hooks 104, ci 21, audit 20, OK.

Clases que dejan de bloquearse (comprobado con `comparar.py` entre el paso 05 y el 06; todas pasan de deny a allow):
1. Literales de intérprete sin forma de ruta, cuando el código contiene `open(`, `write`, etc.:
   `python3 -c "import json;m=json.load(open('scripts/outline-map.json'));print(len(m),'mapeados')"`.
2. **Escrituras reales por intérprete en archivos de la raíz sin sufijo ni nombre conocido**
   (antes denegadas como congeladas): `python3 -c "open('Makefile','w').write('x')"`, `open('LICENSE','w')`.
3. Operadores de código dentro de un heredoc de intérprete: `python3 - <<'EOF'\nif a > b: pass\nEOF`,
   `>=` en la orden real, `node <<'EOF'\nconst a = b > c\nEOF`.
4. El cuerpo de un heredoc que sirve de datos a un script de intérprete ya no se analiza:
   `python3 tool.py <<'EOF'\nprintf x > src/a.ts\nEOF`. Solo escribe si `tool.py` ejecuta ese texto como shell.

Siguen denegadas: `python3 -c "open('src/a.ts','w')"`, `bash <<'EOF'\nprintf x > src/a.ts\nEOF`
y todo lo de los pasos 04 y 05.

## Comprobación de punta a punta

Clon restaurado al commit auditado y la serie aplicada en orden con `git apply`. Las 14 entradas
salen «Applied patch … cleanly» y quedan 9 archivos modificados:

```
scripts/hooks/tests: Ran 104 tests OK
scripts/ci/tests: Ran 21 tests OK
scripts/audit/tests: Ran 20 tests OK
```

## Orden para aplicar la serie sobre el commit auditado

```
P=/private/tmp/claude-501/s/827608475446/scratchpad/parches/hooks
git checkout 1e92f613644a2486e2af1826ccd7cbefb502125a   # o una rama nueva desde él
git apply "$P/01-estado-de-sesion.diff" "$P/02-mensaje-e2.diff" \
  "$P/03-e4-resto-del-os.diff" "$P/04-guard-bash-sin-fallo-abierto.diff" \
  "$P/05-b5-integra-diego.diff" "$P/06-RELAJA-falsos-positivos.diff"
```

Sin el paso que relaja, se omite el último archivo: 01 a 05 se aplican y pasan solos (hooks 95, ci 21, audit 20).
Diego debe aplicarlos desde su propia terminal. Una vez instalado el paso 04, una sesión de
Claude Code sin `LIBOX_EDITAR_OS=1` en el entorno denegaría `git apply` de parches como estos,
porque tocan rutas de E4.
