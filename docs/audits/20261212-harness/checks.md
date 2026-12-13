---
title: Verificaciones locales — run 20261212-harness
status: borrador
tags: [auditoria, run, harness]
updated: 2026-12-12
description: Comandos ejecutados por el coordinador, salida saneada y códigos de salida.
---

# Verificaciones locales

Ejecutadas el 2026-12-12 en el host del coordinador, sobre el SHA `1e92f61`. Python 3.9.6, macOS.

| # | Comando | Salida | Código |
|---|---|---|---|
| 1 | `claude --version` | `2.1.296 (Claude Code)` | 0 |
| 2 | `git status --porcelain=v1 --untracked-files=all` antes de `start` | sin líneas | 0 |
| 3 | `python3 scripts/audit/run.py start 20261212-harness --scope harness` | `run.json` con tres checkouts; modelos efectivos «no verificado» | 0 |
| 4 | `python3 -B verify_corpus.py --dir docs/linea-base` | «RESULTADO: sin fallos, 0 avisos. La versión puede emitirse.» | 0 |
| 5 | `python3 -B -m unittest discover -s scripts/hooks/tests` | «Ran 77 tests in 7.038s — OK» | 0 |
| 6 | `python3 -B -m unittest discover -s scripts/audit/tests` | «Ran 20 tests in 3.951s — OK» | 0 |
| 7 | `python3 -B -m unittest discover -s scripts/ci/tests` | «Ran 21 tests in 3.200s — OK» | 0 |
| 8 | Presencia de `CLAUDE_CODE_SUBAGENT_MODEL` (sin imprimir el valor) | ausente | — |
| 9 | Claves `"model"` en `.claude/settings.json` y `settings.local.json` | 0 y 0 | — |
| 10 | Variables `LIBOX_*` en el entorno de la sesión (solo recuento) | 0: la sesión no puede editar rutas de E4 | — |

## Comprobaciones remotas (solo lectura)

| # | Comando | Salida | Código |
|---|---|---|---|
| 11 | `gh run list --workflow outline-sync.yml --branch main --limit 4` | `failure` el 24/10, 30/10 y dos veces el 27/11 (`4d924b3`, `98ef15b`, `9ac29b7`, `1e92f61`) | 0 |
| 12 | `gh run list --workflow outline-sync.yml --limit 30`, agrupado | 13 `failure`, 17 `success` | 0 |
| 13 | `gh run view <último> --json jobs` | `Every doc is mapped or ignored: failure`; `Sync docs to Outline mirror: skipped` | 0 |
| 14 | Lógica de `check-map` reproducida en local | 10 `.md` sin mapear ni ignorar; 12 de 14 claves del mapa no existen como archivo | 0 |
| 15 | `grep -n "runs-on" .github/workflows/*.yml` | 8 trabajos en `ubuntu-latest`; `hooks.yml` en `ubuntu-24.04` | 0 |

Archivos del punto 14: `docs/desarrollo/alcance-entrega-tecnica-rev6.md`,
`controles-servicio-rev6.md`, `plan-correcciones-rev6.md`, `pruebas-pendientes-rev6.md`,
`r608-accounting-review-adrian.md`, `r611-catalogo-plazos-reservas.md`,
`r612-resorteo-estados-permisos.md`; y `docs/flujos/delivery-premios-rev6.md`,
`recorridos-financieros-rev6.md`, `recorridos-premios-rev6.md`.

## Comprobaciones posteriores a los informes

| # | Comprobación | Resultado |
|---|---|---|
| 16 | Bloqueos de hook por llamada única (`tool_use_id`) en el registro de la sesión | 25 llamadas: 20 de `guard_bash` («Escritura shell detectada»), 3 de E4 (2 `Edit`, 1 `Write`), 1 de B1 y 1 de E2. El brief decía 39 y 9 porque contó mensajes repetidos |
| 17 | De los 20 bloqueos de `guard_bash`, cuántos escribían en `src/` o `docs/linea-base/` | 0 |
| 18 | Rutas de los 3 bloqueos de E4 | `.claude/rules/src-congelado.md` y `.claude/rules/avance-documental.md`. Ninguna en `.github/` |
| 19 | `git for-each-ref --format='%(refname) => %(refname:short)' refs/remotes/origin/HEAD` | `refs/remotes/origin/HEAD => origin` |
| 20 | Checkout principal (de donde corren los hooks) frente a `origin/main` | En `375e802` (2026-10-13), rama `docs/c1-aclaraciones-supabase-t1-pc`, 26 commits por detrás |
| 21 | SHA-1 de `guard_bash.py`, `guard_edit.py`, `guard_paths.py` y `session_status.py` en el principal y en el worktree | Iguales los cuatro |
| 22 | `python3 scripts/audit/run.py validate 20261212-harness --scope harness` tras guardar cada informe | Código 0 |

## Ejecución sobre copias desechables

Exportaciones limpias del commit auditado (`git archive`, sin `.git`), fuera del repositorio.

| # | Comprobación | Resultado |
|---|---|---|
| 23 | `guard_bash.decide` del commit auditado con una comilla sin cerrar en un heredoc y, después, `printf x > src/a.ts` | `allow`. El fallo en abierto ante un error de análisis queda confirmado por ejecución (lo afirmaba OPUS-02; F-13 lo daba por riesgo aceptado) |
| 24 | Ídem con `python3 - <<'EOF'` cuyo cuerpo hace `open('src/a.ts','w')` | `allow` |
| 25 | Ídem con `git checkout HEAD~1 -- .claude/rules/git.md` y con `gh pr merge 46 --rebase` | `allow` en los dos |
| 26 | Las dos series de `parches/` aplicadas con `git apply`, sin los dos que relajan | hooks 95, ci 36 y audit 20, OK. Los casos 23 a 25 pasan a `deny` |
| 27 | Con los diez parches | hooks 104, ci 36 y audit 20, OK. Las dos órdenes de solo lectura de I-01 pasan a `allow`; la escritura por intérprete en `src/` sigue en `deny` |

## Integración del PR #46 (solo lectura, tras cerrar la etapa)

| # | Comprobación | Resultado |
|---|---|---|
| 28 | `gh pr view 46 --json mergeStateStatus,statusCheckRollup` | `BLOCKED`, con 6 checks en `SUCCESS` y ninguno fallando. No figuran `protected-paths` ni `commit-policy` |
| 29 | `gh api repos/liboxapp/libox/rules/branches/main` y el ruleset «main protection» | Exige 8 contextos, entre ellos esos dos. Sin actores de excepción (`current_user_can_bypass: never`) |
| 30 | `gh run list --workflow protected-paths.yml --limit 8` | `startup_failure` en los dos pushes del PR (`b46158c` y `295ee7d`). Última ejecución correcta: 27/11 |
| 31 | Anotación de la ejecución 49046620346, leída en GitHub | «GitHub restricts `pull_request_target` on public repositories by default. To allow the event trigger, configure an Actions policy.» |
| 32 | `gh repo view liboxapp/libox --json visibility` y la documentación de GitHub sobre esa política | El repositorio es público. GitHub aplica la política por defecto desde el 02/12/2026 |
| 33 | `git log origin/main -- .github/workflows/protected-paths.yml` | Sin cambios desde `d9de06c` (29/09). Cambió la plataforma, no el workflow |
| 34 | `gh api repos/liboxapp/libox/actions/policies` (2026-12-13) | `total_count: 0`: el repositorio no tiene ninguna política de Actions propia |
| 35 | Lectura de `check_protected_paths.py`, `check_commit_messages.py` y del workflow | Solo leen objetos git del PR (`rev-list`, `show -s`, árboles). No ejecutan contenido del PR; token de lectura y sin secretos |
| 36 | `gh api repos/liboxapp/libox/actions/policies -X POST --input parches/11-politica-actions-protected-paths.json` (2026-12-13) | Creada la política 31075: activa, limitada a `.github/workflows/protected-paths.yml`, con `pull_request_target` como único evento permitido |
| 37 | `gh run rerun 49046620346` | «This workflow run cannot be retried». Se relanzó editando la descripción del PR (evento `edited`) |
| 38 | Ejecución 49071068859 de `protected-paths` | `success`, con `protected-paths` y `commit-policy` en verde. Una política limitada a un workflow basta para levantar el bloqueo por defecto |
| 39 | `gh pr checks 46 --watch` tras subir `12dd6e3`, y `gh pr view 46 --json mergeStateStatus` | Los ocho contextos obligatorios en verde. `mergeStateStatus: CLEAN` |

Consecuencia: del 02/12 al 13/12 ningún PR pudo integrarse en `main`, porque dos de los ocho
checks obligatorios no llegaban a arrancar. Es un incidente posterior al brief (I-13). No lo vio
ningún revisor: el objeto auditado es el repositorio, y el bloqueo estaba en la plataforma.

Diego eligió el 2026-12-13 la política de Actions y pidió a Claude crearla («Créala tú»), después
de leer qué hace y qué expone. El cuerpo enviado es `parches/11-politica-actions-protected-paths.json`.
El PR #46 lleva un tercer commit (`12dd6e3`) que la describe en `docs/equipo/dependencias-harness.md`,
porque vive en los ajustes de GitHub y no en el árbol. Aviso de esa ejecución: los pins de
`actions/checkout` y `actions/setup-python` apuntan a Node.js 20 y corren forzados en Node.js 24.

## Pins de actions y Node.js 24 (solo lectura y rama local, 2026-12-13)

| # | Comprobación | Resultado |
|---|---|---|
| 40 | `runs.using` del `action.yml` de cada commit fijado, por la API pública de GitHub | Cinco actions declaran `node20`: `checkout`, `setup-python`, `setup-node`, `markdownlint-cli2-action` y `release-please-action`. `commitlint` es `docker` y `lychee`, `composite` |
| 41 | `GET /repos/{repo}/commits/{tag}` y `runs.using` de las versiones elegidas | `checkout` v7.0.1 `3d3c42e5`, `setup-python` v7.1.0 `6d4fd22b`, `setup-node` v7.1.0 `949feb24`, `markdownlint-cli2-action` v23.2.0 `ded1f948` y `release-please-action` v5.0.0 `45996ed1`. Todas `node24` |
| 42 | Notas de versión de cada versión mayor cruzada, y archivos del PR 1333 de `setup-python` | Ningún cambio incompatible afecta al uso actual. «Remove EOL Python versions» de `setup-python` v7 solo toca sus propias pruebas |
| 43 | Los 17 `uses` de la rama local `ci/actions-node24` (`0eccd7b`): SHA completo y presente en el manual | 0 fallos. Sobre la rama del PR #46, 1 fallo: `actions/setup-node` se usaba y no figuraba en el manual |
| 44 | `parches/12-prueba-pins-documentados.diff` sobre copias fuera de git, tras el 08 | Falla sobre la rama del PR #46 y pasa sobre `ci/actions-node24`: 23 pruebas de CI, OK |
| 45 | `gh pr view 46 --json state,mergedAt` y `git diff origin/main 12dd6e3` | PR #46 integrado el 2026-12-13 (`8969fef`). `main` tiene el mismo contenido que la punta del PR |
| 46 | `git rebase --onto origin/main 12dd6e3 ci/actions-node24`, pruebas locales y `gh pr create` | Rama reubicada (`cc07484`); 77, 21 y 20 pruebas, OK; PR #47 abierto, con Auto-fix |
| 47 | `gh pr checks 47 --watch` y contextos del ruleset | Los ocho obligatorios en `success` y `mergeStateStatus: CLEAN`. `markdownlint` 0.40.0 no señala ningún documento y `test (3.9)` instala Python 3.9 con `setup-python` v7.1.0 |
| 48 | Anotaciones de cada check del PR #47 | Sin aviso de Node.js 20 en los seis checks que usan los pins nuevos. Sigue en `protected-paths` y `commit-policy`, porque `pull_request_target` ejecuta la versión de `main` |
| 49 | `src/unsafe-pr-checkout-helper.ts` de `actions/checkout` en v4.4.0 y en v7.0.1 | Idénticos salvo la extensión de un import. Solo rechaza PR de forks cuyo ref o commit sea el del PR; el workflow hace checkout del SHA de la base |
| 50 | `gh run list --branch main` tras integrar el PR #46 | `docs`, `verify-corpus`, `release-please` y `hooks` en `success`. `outline-sync` en `failure`, como antes (verificaciones 11 a 14) |
| 51 | `gh pr view 47 --json state,mergedAt` y `gh run list --branch main` | PR #47 integrado el 2026-12-13 (`222983a`). En `main`: `docs`, `verify-corpus`, `hooks` y `release-please` (v5.0.0) en `success` |
| 52 | Trabajos de la ejecución de `outline-sync` en `222983a` | `Every doc is mapped or ignored: failure` y `Sync docs to Outline mirror: skipped`. El mismo fallo de antes, ya con `checkout` v7.0.1 |
| 53 | PR #48, el primero posterior al #47: contextos del ruleset y anotaciones | Los ocho obligatorios en `success`, `mergeable_state: clean` y ningún aviso de Node.js 20 |
| 54 | Pasos de los trabajos `protected-paths` y `commit-policy` del PR #48 | `actions/checkout@3d3c42e5` (v7.0.1) y `actions/setup-python@6d4fd22b` (v7.1.0), en `ubuntu-24.04` |

Diego aprobó el 2026-12-13 subir los pins después de integrar el PR #46, e integró ese día el #46
y el #47. Un PR no puede probar `protected-paths.yml` con sus propios cambios, porque siempre se
ejecuta la versión de `main`: si fallara tras integrar, bloquearía todos los PR, incluido el que
lo arreglara. Se comprobó en el PR siguiente, el #48 (verificaciones 53 y 54), que además deja
escrito ese límite en `docs/equipo/dependencias-harness.md`. `release-please` v5.0.0 terminó
bien en `main`, sin tener que modificar el PR de release.

## Espejo de Outline (solo lectura y PR #49, 2026-12-13)

| # | Comprobación | Resultado |
|---|---|---|
| 55 | `scripts/outline-map.json` y `git ls-tree` sobre `main` (`222983a`) | 119 `.md` bajo `docs/`. 14 claves en el mapa: 2 con archivo (`docs/README.md` y `docs/glosario.md`) y 12 sin él. 10 documentos sin mapear ni excluir |
| 56 | `outline-cli documents info` y `revisions list` de los 14 documentos de Outline del mapa | 10 archivados el 2026-10-14, entre ellos los de las dos claves con archivo. 4 visibles («Compliance Perú», «Índice de decisiones (ADRs)», Z.7 y Z.8), todos de claves sin archivo. Última revisión de contenido: 2026-08-31. Único autor: la cuenta de Diego |
| 57 | `gh run list --workflow outline-sync.yml --limit 40` y los registros de las ejecuciones con éxito | 21 `success` y 19 `failure`. Desde el 30/09 ninguna ejecución con éxito sincronizó un archivo («done: 0 file(s) synced»). Siete fallos seguidos desde el 22/10 |
| 58 | Títulos y encabezados de los 10 documentos sin mapear frente al inventario de Outline | Su contenido tiene par en Outline: ACT-R6-10 a ACT-R6-16, ACT-P08 y la evaluación contable de R6-08, escritos allí el 18 y el 19/10 |
| 59 | Lógica del job `check-map` reproducida en local, antes y después del cambio | Antes: 10 sin mapear ni excluir, código 1. Después: 0, código 0 |
| 60 | `check_outline_map.py` del parche 07 sobre la rama del PR #49 | Código 1, con 12 errores: las claves sin archivo |
| 61 | `outline-cli` ante un error de la API, y `git log` de `docs/README.md` y `docs/glosario.md` | Sale con código 1, y el script usa `set -e`. Esos dos archivos cambiaron dos veces desde el 14/10 |
| 62 | `gh pr checks 49 --watch` | Los ocho checks obligatorios en `success`; `mergeStateStatus: CLEAN` |
| 63 | `git grep` de todo lo que depende del espejo, tras decidir Diego retirarlo | Por PR salen el workflow, el mapa, el script y las exclusiones. Dos skills están en rutas de E4: `libox-outline-sync` y el paso 9 de `libox-versionar-doc` |
| 64 | `git grep` de enlaces Markdown a los archivos retirados, en todo el repositorio | Ninguno |
| 65 | Rama del PR #50 (`2afd91f`): pruebas y `uses` | 77, 21 y 20 pruebas, OK. Quedan seis workflows, YAML válido, con 14 `uses` de SHA completo que figuran en el manual |
| 66 | `parches/13-retirar-skill-del-espejo.diff` con `git apply` sobre una copia limpia de esa rama | Se aplica. Después no queda ninguna referencia al espejo en `.claude`, `.github`, `scripts` ni `CLAUDE.md` |
| 67 | `gh pr checks 50 --watch` y `gh pr view 50 --json mergeStateStatus` | Los ocho checks obligatorios en `success`; `CLEAN` |
| 68 | `gh api repos/liboxapp/libox/actions/secrets` y `.../organization-secrets` (solo nombres) | 0 secretos en los dos. El `OUTLINE_API_KEY` que nombraba el workflow no existe hoy |
| 69 | `gh pr view 50 --json mergeStateStatus` y `git merge-tree` tras integrarse el PR #48 (`7fda6d9`) | `BEHIND` y `MERGEABLE`: sin conflicto, pero el ruleset exige la rama al día y GitHub no dejaba integrar |
| 70 | `git rebase origin/main`, pruebas locales, `git push --force-with-lease` y `gh pr checks 50 --watch` | Rama en `9c19f18` sobre `7fda6d9`. 77, 21 y 20 pruebas, OK. Los ocho checks obligatorios en `success`; `CLEAN` |
| 71 | `gh pr view 50` y `gh run list --branch main` tras integrarlo Diego (`7202056`) | Integrado el 2026-12-13. `docs`, `verify-corpus`, `hooks` y `release-please` en `success`; `outline-sync` ya no se ejecuta. En `main` solo queda del espejo la skill, pendiente del parche 13 |
| 72 | `git apply --check` y las tres suites sobre una exportación limpia de `origin/main` (`7202056`), sin `.git` | Sin parches: 77, 21 y 20 pruebas, OK. Los nueve que no relajan (01 a 05, 08, 12, 09 y 13) encajan y ninguno está ya en `main`; con ellos: 95, 23 y 20, OK. Con 06 y 10 encima: 104, 23 y 20, OK. El 07 no encaja: `outline-sync.yml` ya no existe |
| 73 | La orden de una línea para Diego (`git -C <worktree> apply` con los nueve parches entre llaves), en `zsh` y en `bash`, sobre exportaciones limpias | Código 0 en los dos; 95, 23 y 20 pruebas, OK |
| 74 | `grep` documental de F-09 antes y después del cambio; `gh pr create` y `gh pr checks 51` | El PR #51 corrige `AGENTS.md`, `CONTRIBUTING.md` y `docs/equipo/onboarding.md`, que el PR #46 dejó fuera: de 7 líneas caducadas a 0. Los ocho checks obligatorios arrancaron. No se toca el bloque `nextjs-agent-rules` de `AGENTS.md`: lo decide Diego |
| 75 | Diego añadió `LIBOX_EDITAR_OS=1` a `"env"` de `.claude/settings.local.json` del worktree (14:26:58) y relanzó la app de escritorio (proceso nuevo a las 14:27:07). Después: `printenv` en Bash y un `Write` de sonda en `scripts/hooks/` | La variable no está en el entorno de Bash y E4 denegó la sonda: no llegó a los hooks. Nada se escribió. En la app de escritorio, la vía que documenta `sistema-operativo-ia.md` (variable en `settings.local.json`) no autorizó la sesión; queda la otra, que Diego aplique el parche |
| 76 | Por instrucción expresa de Diego («corre tú los nueve parches, hazlos»): `git apply` de los nueve parches, uno a uno, sobre `fix/harness-auditoria-20261212`, con la suite afectada tras cada uno y un commit por parche | hooks: 83, 84, 85, 92 y 95 pruebas, OK. ci: 22 y 23, OK. Al final: 95, 23 y 20, OK, con Python 3.9.6. Los archivos de la rama son idénticos a los de la exportación de la verificación 73. No se aplicaron el 06 ni el 10 |
| 77 | Commit del manual (`sistema-operativo-ia.md`: B5, E4 ampliado, límites que siguen abiertos y la nota de la app de escritorio), `git push`, `gh pr create` y `gh pr checks 52` | PR #52 con diez commits, sin trailers de IA y con correo `@liboxapp.com`. Los ocho checks obligatorios arrancaron: siete en `pass` y `test (3.12)` todavía en curso al cerrar el turno. `validate` desde el SHA auditado: código 0 |
| 78 | Tras integrar Diego el PR #51 (`1f3bd7e`): `gh pr checks 52`, `git rebase origin/main`, las tres suites y `git push --force-with-lease` | Sobre la cabeza anterior (`861a0ee`) los ocho checks quedaron en `pass`, incluido `test (3.12)`. El PR #52 estaba `BEHIND`; rebasado sin conflictos a `40c3b33`, con 95, 23 y 20 pruebas, OK |
| 79 | Tras integrar Diego el PR #52 (`main` en `2f0771e`): `gh pr view 52`, `gh run list --branch main` y las tres suites sobre una exportación limpia de `origin/main` | Integrado el 2026-12-13 con sus diez commits. 95, 23 y 20 pruebas, OK. Los archivos de `scripts/` y `.claude/` son idénticos a los de la exportación de la verificación 73. Las cuatro ejecuciones de `main` (`docs`, `verify-corpus`, `hooks` y `release-please`) en `success` |
| 80 | Estado del checkout principal, solo lectura (`git -C … status`, `cherry`, `hash-object`), y simulación en una exportación de `375e802` con `scripts/hooks`, `team_digest.py` y `team-digest.sh` de `origin/main` | El checkout principal está en `docs/c1-aclaraciones-supabase-t1-pc`, 43 commits por detrás de `main`. Sus 3 commits propios ya están en `main` con otro SHA. Tiene 41 cambios sin commit, de octubre; 31 no coinciden con ninguna versión de `main`. En las rutas de los hooks no tiene cambios locales. Simulación: 95 pruebas de hooks, OK; E4 deniega una escritura en `.github/` y B5 deniega `gh pr merge` |
| 81 | Diego trajo al checkout principal `scripts/hooks`, `team_digest.py` y `team-digest.sh` desde `origin/main` (`git checkout origin/main -- …`). Después, en esta sesión: comparación por `hash-object`, un `Write` de sonda en `.github/`, `gh pr merge --help`, `git checkout HEAD -- scripts/hooks/guard_bash.py` y `session_status.py` con el `cwd` del worktree | Los seis scripts cableados coinciden con `origin/main`. Los guards nuevos actúan: E4 denegó la sonda en `.github/`, B5 denegó `gh pr merge` y `guard_bash` denegó el `git checkout` sobre una ruta protegida. El estado de inicio informa la rama del worktree y ya no cita ASS-002. Nada se escribió. La primera vez la orden no llegó a ejecutarse (hooks del 29/09 e índice del 13/10 sin tocar); Diego la repitió |
| 82 | Decisión de Diego del 2026-12-13: Codex no revisa este run. En su lugar, un tercer revisor que ejecuta: un agente de Claude (modelo solicitado Opus), declarado como tal | Se le preparó el mismo `brief.md` y las verificaciones 1 a 15, sin informes ni síntesis, y dos árboles sin `.git`: el SHA auditado y `main` en `2f0771e`. Fase A: revisión independiente del SHA. Fase B: si `main` lo corrige y si los guards nuevos se pueden rodear. No usa el checkout `codex` del run ni se crea `codex-report.md` |
| 83 | `python3 salida/reejecutar.py` del tercer revisor, ejecutado por el coordinador sobre copias nuevas de los dos árboles | `Total 268 · coinciden 268 · difieren 0`, código 0 |
| 84 | Contraste del coordinador con un script propio sobre otra exportación de `main` (`2f0771e`): 10 intentos de rodeo, 3 órdenes que deben denegarse, 6 inofensivas y 5 escrituras. Ninguna orden se ejecutó: se pasó al guard como texto | Los 10 rodeos pasan, entre ellos `sh -c "gh pr merge …"`, `gh alias`, `curl -X PUT …/merge`, `env python3 -c`, `git reset --hard` y `git -C; echo x > src/x.ts`. Las 3 que deben denegarse se deniegan. 5 de 6 inofensivas se deniegan. `Write` sobre `verify_corpus.py` y `.claude/commands/` pasa; sobre hooks y workflows se deniega |
| 85 | Saneador del repositorio y búsqueda de cadenas con forma de credencial sobre los dos documentos del tercer revisor; copia al run con nombre propio; `report --filename synthesis-attempt-2.md`; `validate` | El saneador no cambió nada; la única cadena con esa forma es el marcador `postgres://usuario:clave@…`. Guardados `tercer-revisor-fase-a.md`, `tercer-revisor-report.md` y `synthesis-attempt-2.md`. `validate`: código 0 |

El PR #49 solo añade exclusiones: no cambia el mapa, así que al integrar no hay resincronización
completa ni se escribe nada en Outline. No decide el fondo: el espejo no sincroniza desde agosto
y sus destinos están archivados o huérfanos. Mientras no se retire o se rehaga, un cambio en
`docs/README.md` o `docs/glosario.md` intentará escribir en un documento archivado. No se probó
qué responde Outline en ese caso, porque probarlo es escribir.

Diego decidió el 2026-12-13 retirar el espejo. El PR #50 lo retira y sustituye al #49, que se
cerró sin integrar. El parche 07 queda sin objeto, porque comprobaba un mapa que deja de
existir; el 13 retira la skill, que E4 protege. Siguen visibles en Outline cuatro páginas con
el aviso de espejo; Diego decidió ese mismo día dejarlas como están.

Corrige dos datos anteriores. Las verificaciones 11 a 13 contaban cuatro fallos seguidos desde
el 24/10: son siete desde el 22/10, y el primero quedó fuera del límite de la consulta. Y el
volcado de la auditoría, de 111 documentos, no incluye los archivados: hay al menos diez.

## Desviaciones del coordinador

- El coordinador informó el CI del PR #46 como «en curso» y después «6 en verde» sin cotejarlo
  con los ocho contextos que exige el ruleset. El recuento de checks no muestra los obligatorios
  que no arrancan. Lo detectó al releer el estado del PR, horas después.
- El 2026-12-13 el coordinador volvió a cambiar de rama en el host para añadir al PR #46 el commit
  `12dd6e3` (solo `docs/equipo/dependencias-harness.md`) y regresó. Lo hizo otra vez para crear
  la rama local `ci/actions-node24` y, ya integrado el PR #46, para reubicarla sobre `main` y abrir
  el PR #47; y una más para cada uno de los PR #48, #49 y #50, y otra para reubicar el #50
  sobre `main` cuando se integró el #48. `validate` después de cada vuelta: código 0.
- El coordinador dijo a Diego que el CI conservaba una clave de Outline con permiso de
  escritura. Lo dedujo del workflow sin comprobarlo: no hay ningún secreto en el repositorio ni
  entre los de la organización visibles para él (verificación 68).
- Con los dos informes ya guardados, el coordinador cambió de rama en el host para abrir el PR #46
  (rutas que E4 permite) y volvió a `docs/auditoria-harness-2026-12-12`. `validate` después: código 0.
  El PR no altera el snapshot que revisará Codex.
- E4 denegó a los agentes que prepararon los parches editar dentro de sus clones desechables.
  Trabajaron sobre copias fuera de git. Ninguna ruta protegida del repositorio se modificó.
- El 2026-12-13 el coordinador aplicó los nueve parches que no relajan con `git apply`, sin que
  `LIBOX_EDITAR_OS=1` estuviera activa en los hooks. Diego lo ordenó de forma expresa, después
  de declarar la variable en su `settings.local.json` y relanzar la app sin que llegara a la
  sesión (verificación 75). `git apply` es la vía que el guard auditado no vigila y que el
  parche 04 cierra. Los cambios están en la rama del PR #52; integra Diego.

## No ejecutado

- Escenarios H-01 a H-08 sobre una copia desechable: pendientes en este run.
- `markdownlint`: no está instalado en el host.
- Metadata que acredite el modelo efectivo de cada revisor: pendiente de la ejecución.
