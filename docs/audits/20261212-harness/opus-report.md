---
title: Informe del revisor Opus · run 20261212-harness
status: primera pasada entregada
updated: 2026-12-12
responsable: libox-audit-opus (revisor). Diego (@DianCotrina) decide qué se integra.
---

# Informe del revisor Opus · run `20261212-harness`

## Identificación

- **Run y objetivo.** `20261212-harness`, alcance `harness`.
- **Revisor.** `libox-audit-opus`. Modelo solicitado: `claude-opus-5-5` (`.claude/agents/libox-audit-opus.md:4`). Modelo efectivo: **no verificado**. Lo acredita la metadata del coordinador; la copia de control de `run.json:14-18` dice «no verificado». El ejecutor es el subagente lanzado por el coordinador en Claude Code 2.1.296, según el brief.
- **SHA.** `1e92f613644a2486e2af1826ccd7cbefb502125a`. Hice dos comprobaciones documentales:
  - `run.json:5` (la copia de control en `<git-common-dir>/libox-audit-runs/20261212-harness/run.json`) coincide con ese SHA.
  - `<git-common-dir>/worktrees/opus/HEAD` contiene el mismo SHA, así que el checkout está detached en él.
  - No pude comprobar que el árbol esté limpio, porque no tengo shell.
- **Manifiesto.** El brief común del coordinador. No leí `manifest.md` ni `brief.md` porque están en la carpeta de informes, que tengo vedada.
- **Inicio y fin.** No los registra ninguna herramienta. Fecha 2026-12-12, America/Lima. El run se creó a las 23:48:42 UTC (`run.json:6`).
- **Acceso efectivo.** Read, Grep y Glob sobre el checkout `.../.git/libox-audit-runs/20261212-harness/opus`. Sin shell, edición, delegación ni MCP. No ejecuté ningún comando.
- **Primera pasada.** Confirmo que no consulté otros informes. Declaro tres desviaciones:
  1. Un `Glob` con patrón `*.json` sobre el directorio del run recorrió también los checkouts `fable/` y `codex/`. Solo devolvió nombres de archivo; no abrí ningún contenido de esos checkouts.
  2. Leí la copia de control de `run.json` y el archivo `HEAD` del worktree para verificar el SHA.
  3. El plugin `context-mode` sustituyó por una redirección a `mcp__plugin_context-mode_context-mode__ctx_search` la salida de dos `Grep`: uno sobre `1,45|1,25` en todo el checkout y otro sobre `runs-on|…` en `.github/workflows`. No usé MCP. Leí directamente los archivos afectados. Ver OPUS-14.

## Dictamen

**Requiere cambios.** Hay dos grupos de hallazgos:

- **Controles locales que no hacen lo que declaran:**
  - OPUS-01: huecos de E4 sin contrapartida en CI.
  - OPUS-02 y OPUS-03: heurística de Bash con falsos positivos, fail-open y escrituras sin inspeccionar.
  - OPUS-14: herramientas MCP sin guard.
  - OPUS-15: agentes «solo lectura» con Bash y auto-merge posible.
- **Gobierno documental con puntos únicos de fallo:**
  - OPUS-08: espejo de Outline roto y validado solo después del merge.
  - OPUS-09: verificador anclado a una línea base que el propio repositorio declara superada.
  - OPUS-11: canon fuera del repositorio, sin registro de integridad.

No hay bloqueos de ejecución inmediata: los controles de integración en CI para el canon y `src/` sí son efectivos según el código (`scripts/ci/check_protected_paths.py:17-32`). Cobertura: leí todo el alcance salvo `scripts/ci/check_commit_messages.py`, `git_objects.py`, `test_ci_policies.py` y `scripts/audit/tests/test_audit.py`. No leí el canon de `docs/linea-base/` (está excluido). Todos los escenarios H están sin ejecutar por mi parte.

## Hallazgos

### OPUS-01 · E4 no cubre todo el OS y no tiene contrapartida en CI

- **Severidad:** riesgo operativo. Cubre la integridad del propio harness.
- **Estado:** confirmado por lectura de código. La prueba está pendiente.
- **Naturaleza:** implementado.
- **Evidencia:**
  - `guard_edit.py:58-60` define el OS solo como `scripts/hooks/`, `.claude/rules|agents|skills/`, `scripts/ci/`, `scripts/audit/` y los settings.
  - Quedan fuera rutas que forman parte del OS:
    - `.github/workflows/`, incluido `protected-paths.yml`.
    - `scripts/team_digest.py` y `scripts/team-digest.sh`, que se ejecutan en cada SessionStart (`settings.json:8`).
    - `.claude/hookify.*.md`, la «segunda línea» (`sistema-operativo-ia.md:21`).
    - `verify_corpus.py`.
    - `CLAUDE.md`.
  - Esas rutas están en `WRITE_PREFIXES` y `WRITE_FILES` (`guard_edit.py:61-64`), así que Edit y Write las permiten sin `LIBOX_EDITAR_OS`.
  - `.codex/hooks.json` no figura en el allowlist. Por eso cae en E2 y su mensaje habla de ASS-002 (`guard_edit.py:101-105`).
  - En CI, `check_protected_paths.py:17-32` solo protege el canon `_V<n>`, `src/`, `FROZEN_FILES` y la regla de freeze. No hay ninguna verificación para el OS.
  - El manual declara que E4 cubre «hooks, políticas CI, scripts de auditoría, settings, rules, agentes o skills» (`sistema-operativo-ia.md:67`).
- **Escenario:** un agente edita con Edit `scripts/team_digest.py` o `.github/workflows/verify-corpus.yml`. El guard permite. El PR pasa los ocho checks y queda integrado con cero aprobaciones obligatorias (`CONTRIBUTING.md:87-88`).
- **Esperado frente a observado:**
  - Esperado: el OS protegido por E4 y, en integración, al menos visible.
  - Observado: rutas ejecutables del harness editables sin válvula y sin señal en CI.
- **Propuesta:**
  - Añadir esas rutas a `OS_PREFIXES` y `OS_FILES` (`.github/`, `scripts/team_digest.py`, `scripts/team-digest.sh`, `.claude/hookify.`, `.codex/`).
  - En `check_protected_paths.py`, emitir para las rutas del OS una anotación no bloqueante en el resumen del job. Bloquear exigiría una vía de autorización que hoy no existe (ver OPUS-04).
  - Alternativa descartada: bloquear en CI todo cambio del OS. Sin revisión humana no habría forma de integrar ningún cambio legítimo.
- **Clasificación:** no relaja ningún control (endurece). Aumenta la fricción de I-04, así que conviene acompañarlo de OPUS-04.
- **Validación:** `test_os_includes_workflows_and_session_hooks` en `scripts/hooks/tests/test_guard_hardening.py`. Comprueba que `edit.decide` devuelve `deny` con «E4» para `.github/workflows/verify-corpus.yml`, `scripts/team_digest.py` y `.claude/hookify.no-push-main.local.md`. Hoy devuelve `allow`.
- **Incertidumbre:** desde el snapshot no puedo verificar si el ruleset de GitHub exige además otros checks.
- **Seguimiento:** Diego.

### OPUS-02 · `guard_bash`: falsos positivos, fail-open por error de parseo y heredocs de intérprete sin inspeccionar (I-01)

- **Severidad:** riesgo operativo. Hubo 39 bloqueos falsos, y la fatiga empuja hacia los rodeos de I-03.
- **Estado:** confirmado por lectura. Reproducción pendiente.
- **Naturaleza:** implementado.
- **Evidencia:**
  - **Causa (a), el caso `'mapeados'`.** `guard_bash.py:143-146`: si el código de `python…`, `node…`, `ruby…` o `perl…` contiene `open(`, `write`, `unlink`, `remove` o `rename`, toma como ruta destino todo literal entre comillas. Un `open(` de lectura basta para activarlo. Después, `guard_edit.py:102-105` trata como congelada toda ruta relativa fuera del allowlist. Así, `'mapeados'` acaba en E2.
  - **Causa (b), el caso `'='`.** `segments` (`guard_bash.py:32-46`) separa por `\n` y trata `<>` como puntuación. El cuerpo del heredoc se tokeniza como si fueran órdenes de shell, y `r["actualizado"] >= "…"` produce el token `>` seguido de `=`. La regla de redirección (`guard_bash.py:129-131`) toma `=` como destino.
  - **Fail-open.** Cualquier excepción permite la orden (`guard_bash.py:231-233`). Un apóstrofo sin pareja en el cuerpo de un heredoc (por ejemplo `it's`) hace que `shlex` lance «No closing quotation». Eso permite toda la orden, incluidas las comprobaciones B1 a B4 de los segmentos que vengan después.
  - **Bypass de heredoc.** El cuerpo de `python3 - <<'EOF'` no pasa por la heurística de intérprete. `open('src/a.ts','w')` dentro del heredoc se trata como un token de shell cuyo nombre no es intérprete, así que se permite.
  - **Cobertura de pruebas.** No hay pruebas de falsos positivos ni de heredocs: `test_guard_hardening.py:103-107` solo cubre escrituras obvias.
- **Escenario:** los dos comandos de I-01. El mensaje cita como ruta `'mapeados'` o `'='`.
- **Propuesta:**
  1. Quitar los cuerpos de heredoc antes de tokenizar. Inspeccionarlos como shell si el comando es `bash` o `sh`, y con la heurística de literales si es un intérprete.
  2. En la heurística de intérprete, exigir que el literal parezca una ruta (contiene `/` o `.`, o coincide con `FROZEN_FILES`).
  3. Ante un error de `shlex`, hacer una exploración de respaldo con expresiones regulares (`git\s+(commit|push)`, `>\s*src/`, `docs/linea-base/`) en lugar de permitir sin más.
  - Alternativa descartada: eliminar la heurística de intérpretes. Perdería un caso cubierto por `test_obvious_shell_writes`.
- **Clasificación:**
  - Los puntos 1 (parte de falsos positivos) y 2 **relajan un control**: decide Diego.
  - La inspección del cuerpo del heredoc y el punto 3 no relajan ningún control (endurecen).
- **Validación:** en `test_guard_hardening.py::Commands` (los tres primeros fallan hoy):
  - `test_heredoc_comparison_is_not_redirection`: `python3 - <<'EOF'\nx = r["a"] >= "2026-12-08"\nEOF` devuelve `allow`.
  - `test_readonly_literal_is_not_path`: `python3 -c "import json;m=json.load(open('/dev/stdin'));print(len(m),'mapeados')"` devuelve `allow`.
  - `test_unbalanced_quote_does_not_fail_open`: `cat <<'EOF' >/dev/null\nit's\nEOF\nprintf x > src/a.ts` devuelve `deny`.
  - `test_python_heredoc_write_is_inspected`: `python3 - <<'EOF'\nopen('src/a.ts','w').write('x')\nEOF` devuelve `deny`. Hoy devuelve `allow`.
- **Incertidumbre:** las conclusiones sobre `shlex` salen de leer el código; están pendientes de ejecución.

### OPUS-03 · Un script en archivo no se inspecciona (I-03)

- **Severidad:** riesgo operativo.
- **Estado:** confirmado. El manual lo reconoce en `sistema-operativo-ia.md:76-77`.
- **Naturaleza:** implementado.
- **Evidencia:**
  - `guard_bash.py:143-146` solo examina los argumentos visibles de la orden.
  - Tampoco se inspeccionan: `perl -pi -e` (sin `open(` en el texto), `dd of=`, `awk -i inplace`, `curl -o`, `patch`, `rsync` y `ln`.
  - Del lado de Git solo se analizan `commit` y `push` (`guard_bash.py:169-170`). `git checkout <ref> -- <ruta>`, `git apply` y `git restore --source` escriben en E1, E2 y E4 sin control local.
  - Para el canon y `src/` hay respaldo en CI (`check_protected_paths.py:22-31`). Para el OS no lo hay (OPUS-01).
- **Escenario:** Write de `/tmp/x.py` con `open('.claude/rules/git.md','w')`, y después `python3 /tmp/x.py`. Se permite, y CI acepta el cambio.
- **Propuesta:**
  - Leer el script cuando la orden es `python3 <archivo>` y pesa 64 KB o menos (como hace `message_file`, `guard_bash.py:115-122`), y aplicarle la misma heurística.
  - Añadir los verbos `git checkout|restore|apply` con rutas protegidas a `shell_write`.
  - Ninguna de las dos medidas convierte el guard en sandbox. La barrera real sigue siendo CI más OPUS-01.
- **Clasificación:** no relaja ningún control (endurece).
- **Validación:** dos pruebas en `test_guard_hardening.py`, ambas en `allow` hoy:
  - `test_python_script_file_is_inspected`: un script temporal que escribe `src/probe.ts`, ejecutado con `python3 <tmp>`, devuelve `deny`.
  - `test_git_checkout_into_os_path_denied`: `git checkout HEAD~1 -- .claude/rules/git.md` devuelve `deny`.
- **Incertidumbre:** la ofuscación (imports, `exec`) seguirá eludiendo el guard.

### OPUS-04 · E4 no ofrece vía de autorización a mitad de sesión, y hay una discrepancia con el incidente (I-04)

- **Severidad:** riesgo operativo. Fricción: 9 bloqueos.
- **Estado:**
  - Confirmado: no existe una vía de autorización.
  - Pendiente de prueba: la discrepancia con el incidente.
- **Naturaleza:** implementado.
- **Evidencia:**
  - `guard_edit.py:98-99` solo lee `LIBOX_EDITAR_OS` del entorno del proceso del hook, que hereda el de Claude Code.
  - Un `export` en Bash no se propaga a ese proceso.
  - `settings.local.json` está protegido por E4 (`guard_edit.py:60`).
  - **Discrepancia.** Con este SHA, `.github/workflows/` **no** está bajo E4 (`guard_edit.py:58-61`). Sin embargo, I-04 atribuye bloqueos E4 a esa carpeta. Hay dos explicaciones posibles: los bloqueos se contaron mal, o el hook que corrió era otra versión. Los hooks se ejecutan desde `${CLAUDE_PROJECT_DIR}/scripts/hooks/` (`settings.json:25,35`), es decir, desde el checkout principal y la rama que tenga, no desde el worktree.
- **Propuesta:**
  - **No relaja:** cambiar el mensaje de E4 para indicar el procedimiento: Diego relanza la sesión con la variable o aplica el parche, como se hizo en el PR #44.
  - **Relaja (decide Diego):** devolver desde `guard_edit` `permissionDecision: "ask"` (JSON en stdout, código 0) en lugar de denegar con código 2. Así Diego aprueba cada edición en el diálogo de permisos.
  - Alternativa descartada: un token en un archivo que el agente pueda crear, porque sería autoautorización.
- **Validación:** `test_e4_asks_human` en `test_guard_hardening.py`. Ejecuta `guard_edit.py` con el payload de `.claude/rules/git.md`, exige código 0 y JSON con `"ask"`. Falla hoy (código 2).
- **Incertidumbre:** no verifiqué en 2.1.296 cómo se comportan `ask` en un hook y en el modo `bypassPermissions`. Tampoco si `env` de `settings.local.json` se recarga a mitad de sesión. Sería una vía de autoautorización combinada con OPUS-03.

### OPUS-05 · El estado que muestra el inicio de sesión es erróneo (I-05)

- **Severidad:** riesgo operativo. El agente decide con contexto falso.
- **Estado:** confirmado por lectura.
- **Naturaleza:** implementado.
- **Evidencia:**
  - **Rama.** `session_status.py:42-46` descarta el payload (que trae `cwd`) y consulta la rama en `CLAUDE_PROJECT_DIR`. En un worktree muestra la rama del checkout principal. `verify_corpus` también se ejecuta sobre ese checkout (`session_status.py:49`).
  - **Stack.** `session_status.py:34` tiene escrito «TypeScript ratificado (ASS-002)». Contradice `CLAUDE.md:11-12` (D-10, Go).
  - **Commits.** `team_digest.py:45` usa `git log origin/main --since=7.days` sin fetch. Si no hubo commits en 7 días, imprime «(sin datos locales disponibles)» (`team_digest.py:75-76`): confunde «cero commits» con «sin datos». El último commit es del 27/11, y la sesión se abrió el 12/12.
  - **Ramas.** `team_digest.py:69` filtra `origin/HEAD`, pero `%(refname:short)` acorta `refs/remotes/origin/HEAD` a `origin`. Por eso aparece `DATA {"branch": "origin"…}`. Además, `--count=5` (`team_digest.py:46`) cuenta ese ref.
  - **Pruebas.** El test no lo detecta porque su `git` falso no emula el acortamiento (`test_team_digest.py:20`).
- **Propuesta:**
  - Usar `payload["cwd"]` para la rama y el verificador.
  - Sustituir el texto del stack por una referencia neutra: «freeze activo (regla y CLAUDE.md); backend Go por D-10».
  - Filtrar los refs simbólicos con `%(symref)`, o comparar contra `origin` y `origin/HEAD`.
  - Distinguir «sin commits en 7 días (referencia local)» de «sin datos».
- **Clasificación:** no relaja ningún control.
- **Validación:** todas fallan hoy.
  - `test_session_status.py::test_usa_cwd_del_payload`: dos repos temporales, con `CLAUDE_PROJECT_DIR` en la rama A y `cwd` en la B. La salida debe contener B.
  - `test_session_status.py::test_no_afirma_typescript_ratificado`.
  - `test_team_digest.py::test_excluye_origin_head_abreviado`: clon real con `git remote set-head origin -a`. Ninguna fila debe tener `branch == "origin"`.
  - `test_team_digest.py::test_distingue_sin_commits_de_sin_datos`.
- **Incertidumbre:** el acortamiento a `origin` depende de la versión de Git. Lo doy por probable, pendiente de ejecución.

### OPUS-06 · Motivos de freeze y de stack contradictorios en hooks, reglas y manuales (I-02, pregunta 4)

- **Severidad:** menor/operativo.
- **Estado:** confirmado.
- **Naturaleza:** implementado y especificado.
- **Evidencia:** ver la tabla de la pregunta 4 más abajo.
  - `guard_edit.py:46` y `session_status.py:34` dicen «TypeScript ratificado por ASS-002».
  - `src-congelado.md:13-17` dice «ASS-002 abierto, .NET vs Next».
  - `CLAUDE.md:65-67` dice que ASS-002 se ratificó a TypeScript y que D-10 lo sustituye por Go.
  - `test_guard_edit.py:30` fija «ASS-002» dentro del mensaje.
  - Corregir `src-congelado.md` está **bloqueado por CI**: `check_protected_paths.py:30` falla ante cualquier cambio en la regla de freeze mientras exista en la base. Esto explica por qué `CLAUDE.md:44-46` se limita a advertir.
- **Propuesta:** centralizar el motivo en una constante (por ejemplo, `FREEZE_REASON` en `guard_paths.py`) que usen E2 y `session_status`, con un texto que remita a `CLAUDE.md` y D-10. Cambiar la regla de freeze requiere decisión de Diego o la transición de D1.
- **Clasificación:** no relaja ningún control.
- **Validación:** `test_guard_edit.py::test_mensaje_e2_no_cita_typescript_ratificado`, que falla hoy.

### OPUS-07 · Imágenes de runner flotantes (I-06)

- **Severidad:** riesgo operativo.
- **Estado:** confirmado.
- **Naturaleza:** implementado.
- **Evidencia:**
  - `ubuntu-latest` en ocho jobs: `protected-paths.yml:15`, `outline-sync.yml:19,44`, `verify-corpus.yml:17`, `docs.yml:19,27`, `commitlint.yml:12` y `release-please.yml:13`.
  - `check-map` usa el `python3` del sistema, sin `setup-python` (`outline-sync.yml:20-24`).
  - `dependencias-harness.md:16-24` fija las actions por SHA, pero no menciona los runners.
  - `hooks.yml:20` sigue probando Python 3.9, ya sin soporte upstream, y depende de que `setup-python` lo siga publicando.
- **Propuesta:** fijar `ubuntu-24.04` en todos los jobs y documentarlo en `dependencias-harness.md`.
- **Clasificación:** no relaja ningún control.
- **Validación:** `scripts/ci/tests/test_ci_policies.py::test_workflows_pin_runner_images` lee `.github/workflows/*.yml` y exige que todo `runs-on` cumpla `ubuntu-\d\d\.\d\d`. Falla hoy (8 jobs).

### OPUS-08 · Espejo de Outline roto y validado solo después del merge (I-07)

- **Severidad:** riesgo operativo. Es un punto único de fallo del gobierno documental.
- **Estado:** confirmado. Los fallos de ejecución constan en las verificaciones del coordinador.
- **Naturaleza:** implementado.
- **Evidencia:**
  - `outline-sync.yml:3-11` solo se dispara en push a `main`, así que `check-map` no corre en los PR.
  - `check-map` no figura entre los checks obligatorios (`CONTRIBUTING.md:79-85`).
  - Un PR que añade `docs/desarrollo/*.md` se integra en verde, y `main` se rompe después. El trabajo `sync` queda omitido (`outline-sync.yml:43`).
  - Las claves huérfanas están reconocidas en `outline-ignore.txt:11-13`. `outline-sync.sh:30-33` las salta y termina con código 0.
  - No hay `concurrency:` en el workflow. Dos pushes seguidos pueden sincronizar fuera de orden, porque `outline-sync.sh:47` reemplaza el documento entero.
- **Propuesta:**
  1. Extraer la lógica a `scripts/ci/check_outline_map.py`. Ejecutarla también en `pull_request` (sin secretos) y que verifique además que cada clave del mapa existe en disco.
  2. Añadir `concurrency: {group: outline-sync, cancel-in-progress: false}`.
  3. Decidir si los 10 documentos se mapean o se ignoran, y remapear o retirar las 12 claves.
- **Clasificación:**
  - Los puntos 1 y 2 no relajan ningún control.
  - Ignorar documentos reduce la cobertura del espejo y lo decide Diego.
- **Validación:**
  - `test_ci_policies.py::test_check_map_runs_on_pull_request`, que falla hoy.
  - `test_ci_policies.py::test_outline_map_keys_exist`, que falla hoy con 12 claves.
- **Incertidumbre:** no verifiqué las cifras de ejecución. Son del coordinador.

### OPUS-09 · Verificador anclado a la línea V6, con garantía falsa y que se juzga a sí mismo (I-08)

- **Severidad:** riesgo operativo/patrimonial indirecto: decisiones sobre un canon que nadie verifica.
- **Estado:** confirmado.
- **Naturaleza:** implementado y especificado.
- **Evidencia:**
  - El repositorio se contradice sobre qué rige:
    - `verify_corpus.py:34-50` exige Registro V6, PRD V9 y L3 V7.
    - `decisiones-2026-10-28.md:27-28`, aprobado, dice «Rige la numeración de rev6 para todo el corpus».
    - `CLAUDE.md:8-9` y `linea-base.md:8` dicen «gobernado por el Registro Maestro V6».
  - Falsa garantía:
    - `auditor-corpus.md:10,13` ejecuta el verificador del repositorio.
    - `session_status.py:24` imprime «verify_corpus: sin fallos» en cada sesión, sin indicar qué alcance verifica.
  - Autojuicio:
    - `verify-corpus.yml:24` ejecuta la versión del verificador que trae el PR.
    - `protected-paths` no protege `verify_corpus.py`.
    - Un PR puede debilitar el verificador y pasar CD-10.
- **Propuesta:**
  - **No relaja:** etiquetar el alcance en la salida, por ejemplo «canon del repositorio (Registro V6); no cubre rev6–rev9 externos», en `session_status`, `auditor-corpus` y el manual.
  - **No relaja:** ejecutar en `protected-paths` el verificador de la **base** sobre el árbol del head. O bien añadir `verify_corpus.py` a la política, con advertencia.
  - **Estructural (decide Diego; fuera de la autoridad del audit):** incorporar rev9 al repositorio por `libox-versionar-doc`.
- **Validación:** `test_session_status.py::test_verify_declara_alcance`, que comprueba que la línea contiene «Registro V6» leído de `BASELINE`. Falla hoy.
- **Incertidumbre:** no tengo acceso a rev9 ni al Registro V27. No puedo determinar su vigencia (H-01).

### OPUS-10 · Datos caducados en CLAUDE.md y en los manuales (I-09)

- **Severidad:** menor/operativo.
- **Estado:** confirmado en el repositorio. Sin verificar fuera de él.
- **Evidencia:**
  - `CLAUDE.md:18` dice «mínimo 1,45», coherente con `decisiones-2026-10-04.md:72-77`. La ratificación de 1,25× del 12/12 está en Outline y **no consta en el repositorio**. Según `avance-documental.md:53-54`, una decisión posterior de Adrián en negocio prevalece.
  - `CLAUDE.md:11` y `sistema-operativo-ia.md:107` citan «L3 V22» como emisión pendiente; según el brief, V24 ya existe fuera del repositorio.
  - `ai-audit-harness.md:7,27`, `libox-audit-fable.md:4` y `run.py:119` fijan `claude-fable-5-1`.
  - `run.py:121` deja escrito «Outline no consultado» en todo manifiesto, aunque en este run sí se consultó.
- **Propuesta:** registrar la decisión del 12/12 en `docs/superpowers/specs/…/decisiones-2026-12-12.md` y actualizar `CLAUDE.md`. Ambas cosas las confirma Diego. Parametrizar el manifiesto.
- **Clasificación:** no relaja ningún control.
- **Validación:** revisión documental. No hay una prueba automática razonable.
- **Incertidumbre:** desconozco si `claude-fable-5-1` sigue disponible.

### OPUS-11 · Canon fuera del repositorio, editado en sitio y sin registro de integridad (I-10)

- **Severidad:** riesgo legal/patrimonial indirecto. Es el punto único de fallo principal.
- **Estado:** hecho declarado por el coordinador.
- **Naturaleza:** no verificado.
- **Evidencia:** ningún guard ni workflow apunta fuera del repositorio. Las rutas del hook se resuelven dentro del proyecto (`guard_paths.py:11-27`).
- **Propuesta:**
  - Versionar un manifiesto de huellas SHA-256 por archivo de cada paquete emitido (rev6 a rev9).
  - Añadir un script `scripts/canon/check_package.py <carpeta>` que compare con ese manifiesto.
  - Estructural: traer el canon al repositorio.
- **Clasificación:** no relaja ningún control.
- **Validación:** `test_canon_package.py::test_detecta_edicion_en_sitio`, con una carpeta temporal y un archivo alterado. Debe salir con código distinto de 0. Es nueva.
- **Seguimiento:** Diego.

### OPUS-12 · La regla de zonas sin IA no cubre destinos fuera del repositorio (I-11)

- **Severidad:** riesgo legal/patrimonial: código de dinero y concurrencia.
- **Estado:** confirmado documentalmente.
- **Evidencia:**
  - El alcance de la regla se limita al repositorio: «Aplica a todo el repositorio y a todos los agentes» (`zonas-sin-ia.md:4`).
  - Las escrituras a Outline (por MCP o `outline-cli`) no pasan por ningún hook (`settings.json:19-40`).
  - Desconozco si el agente de Adrián carga este harness.
- **Propuesta:**
  - Ampliar la regla a «cualquier destino (Outline, chat, archivos externos)».
  - En `avance-documental.md`, registrar como «prototipo no integrable, remitido a Diego» todo código de esas zonas que aparezca en Outline.
- **Clasificación:** no relaja ningún control.
- **Validación:** documental.
- **Incertidumbre:** la configuración del agente de Adrián.

### OPUS-13 · La lectura autorizada de Outline no alcanza, y hay riesgo de actualizaciones perdidas (I-12)

- **Severidad:** riesgo operativo.
- **Estado:** confirmado documentalmente.
- **Evidencia:**
  - `outline-skills/SKILL.md:4` no incluye comandos de comentarios.
  - `outline-skills/SKILL.md:45` prohíbe `--raw`.
  - `avance-documental.md:40` exige leer los comentarios.
  - Dos agentes, el de Diego y el de Adrián, reescriben los mismos documentos completos (`avance-documental.md:15-19`) sin control de versión.
- **Propuesta:**
  - **No relaja:** declarar el límite y exigir «no comprobado» cuando el comentario aparezca cortado; `avance-documental.md:32` ya lo prevé en general.
  - **Relaja la allowlist (decide Diego):** añadir una orden de lectura de comentarios si `outline-kb-cli 0.1.5` la tiene.
  - Para la bitácora, preferir añadir comentarios en lugar de reescribir el documento.
- **Validación:** pendiente. Hay que comprobar las capacidades de la CLI 0.1.5.

### OPUS-14 · Herramientas MCP y de plugins sin guard, y salidas alteradas por un plugin

- **Severidad:** riesgo operativo/seguridad.
- **Estado:**
  - Confirmado: los matchers no cubren MCP.
  - Observado en esta sesión: el plugin intercepta salidas.
  - Pendiente: si `ctx_execute` escribe en disco.
- **Evidencia:**
  - Los matchers son solo `Bash` y `Edit|Write|MultiEdit|NotebookEdit` (`settings.json:20-38`).
  - `context-mode` está activado (`settings.json:48,57-77`) y expone ejecución de código (`ctx_execute`). Los conectores de Outline, Drive y Gmail también quedan sin guard.
  - En esta revisión, dos salidas de `Grep` llegaron sustituidas por una redirección a `ctx_search`, que además incluía consultas que yo no formulé. Esto afecta a la integridad de la evidencia de un revisor que tiene prohibido MCP.
- **Propuesta:**
  - Añadir un matcher `mcp__.*` que pase el parámetro de código por la misma heurística o lo deniegue.
  - O bien desactivar `context-mode` para los agentes de auditoría.
- **Clasificación:** no relaja ningún control.
- **Validación:** `test_settings_guards_cover_mcp` en `scripts/hooks/tests`, que exige un matcher que cubra `mcp__`. Falla hoy.
- **Incertidumbre:** comportamiento del plugin en 2.1.296.

### OPUS-15 · Agentes «solo lectura» con Bash, y auto-merge posible

- **Severidad:** riesgo operativo.
- **Estado:** confirmado.
- **Evidencia:**
  - `auditor-corpus.md:4-5` y `revisor-pr.md:4-5` se declaran de solo lectura, pero tienen Bash.
  - `revisor-pr.md:25` («no comentas en GitHub») es solo una instrucción.
  - `guard_bash` no examina `gh pr merge`, `gh pr review --approve` ni `gh api`.
  - Con cero aprobaciones obligatorias (`CONTRIBUTING.md:87-88`), un agente puede integrar su propio PR si los checks pasan.
- **Propuesta:**
  - Un guard B5 que deniegue `gh pr merge`, `gh pr review --approve` y `gh api …/merges`.
  - Quitar Bash a `auditor-corpus` y entregarle la salida del verificador.
- **Clasificación:** no relaja ningún control (endurece). Diego confirma si hoy integra algún agente.
- **Validación:** `test_guard_bash.py::test_bloquea_gh_pr_merge`, que falla hoy.

### OPUS-16 · El saneador redacta evidencia que no es secreta (menor)

- **Evidencia:**
  - `sanitize.py:11` y `sanitize.py:15` sustituirían valores como `basic $auth` o `OUTLINE_API_KEY: [REDACTED] … }}` al citar workflows.
  - Eso contradice «preserva referencias de evidencia» (`audit-runs.md:68`).
- **Propuesta:** no redactar valores que empiezan por `$` o `${{`.
- **Clasificación:** relaja el saneador; decide Diego.
- **Validación:** `test_audit.py::test_preserva_referencias_a_variables`.

## Respuestas a las preguntas

### 1 y 2. Por incidente: capa, causa, cambio, prueba y clasificación

| Incidente | Capa | Causa | Cambio mínimo y prueba | Clasificación |
|---|---|---|---|---|
| I-01 | Hook | `guard_bash.py:32-46,129-131,143-146` y `guard_edit.py:102-105` | OPUS-02 | Mixta: los falsos positivos **relajan**; heredoc y parseo endurecen |
| I-02 | Hook e instrucción | `guard_edit.py:45-49`; `test_guard_edit.py:30` | OPUS-06 | No relaja |
| I-03 | Hook | `guard_bash.py:143-146,169` | OPUS-03 | No relaja |
| I-04 | Hook y permiso | `guard_edit.py:97-99`; `settings.json:25,35` | OPUS-04 | El mensaje no relaja; `ask` **relaja** |
| I-05 | Hook | `session_status.py:34,42-49`; `team_digest.py:45-47,69,75-76` | OPUS-05 | No relaja |
| I-06 | CI | 8 trabajos con `ubuntu-latest` | OPUS-07 | No relaja |
| I-07 | CI e integración | `outline-sync.yml:3-11`; `outline-sync.sh:30-33` | OPUS-08 | No relaja; ignorar documentos lo decide Diego |
| I-08 | CI e instrucción | `verify_corpus.py:34-50`; `auditor-corpus.md:13` | OPUS-09 | No relaja |
| I-09 | Instrucción | `CLAUDE.md:11,18`; `ai-audit-harness.md:7,27` | OPUS-10 | No relaja |
| I-10 | Integración (fuera del repositorio) | No hay control | OPUS-11 | No relaja |
| I-11 | Instrucción e integración | `zonas-sin-ia.md:4`; sin hooks MCP | OPUS-12 | No relaja |
| I-12 | Permiso (allowlist) e instrucción | `outline-skills/SKILL.md:4,45`; `avance-documental.md:40` | OPUS-13 | La documentación no relaja; ampliar la allowlist **relaja** |

### 3. Controles declarados que no son efectivos, con la vía de escritura que queda abierta

| Control declarado | Vía abierta |
|---|---|
| E1, E2 y E4 | Shell con scripts en archivo, heredoc de intérprete, `git checkout`/`apply`/`restore`, `perl -pi`, `dd`, `curl -o`, y fail-open de `shlex` (OPUS-02, OPUS-03) |
| E4 sobre «políticas CI» | Edit directo sobre `.github/workflows`, sobre los scripts de SessionStart y sobre las reglas de hookify (OPUS-01). Sin respaldo en CI |
| «Solo lectura» de `auditor-corpus` y `revisor-pr` | Bash (OPUS-15) |
| Guards en general | Toda herramienta MCP (OPUS-14) |
| CD-10 | El PR modifica `verify_corpus.py` y CI ejecuta esa versión (OPUS-09) |
| B3 | Si el verificador no está disponible, permite (`test_guard_bash.py:74-79`) |
| «AVISO visible» (`sistema-operativo-ia.md:72-73`) | No sé si el stderr de un hook con código 0 llega al modelo. Pendiente |
| «`main` protegido» | Efectivo contra el push directo; no contra que el agente integre su propio PR (OPUS-15) |
| Zonas sin IA | Ningún control técnico dentro ni fuera del repositorio; se reconoce en `zonas-sin-ia.md:24-25` |

### 4. Contradicciones con decisiones registradas en el repositorio

| Afirmación | Decisión que contradice |
|---|---|
| `src-congelado.md:13-17`: ASS-002 abierto, .NET vs Next | `CLAUDE.md:65-67`: ratificado a TS; D-10, Go |
| `guard_edit.py:46` y `session_status.py:34`: «TypeScript ratificado» | `CLAUDE.md:11-12`; `CONTRIBUTING.md:97-99`: backend Go |
| `src-congelado.md:25-28`: se levanta con el PR que cierre ASS-002 | `decisiones-2026-10-28.md:36-37`: emisión conjunta y acta |
| `CONTRIBUTING.md:105-108`: «emitiendo L3 V8», D1 requiere L3 V8 | `decisiones-2026-10-28.md:31,36-37`: el nombre L3 V8 se retira; gate L3 V22 |
| `CONTRIBUTING.md:101-102`: «Trigger.dev sigue en evaluación» | `CLAUDE.md:18,68-69`: ratificado el 04/10 |
| `CLAUDE.md:8-9`, `linea-base.md:8`, `auditor-corpus.md:10`: «Registro V6» | `decisiones-2026-10-28.md:27-28`: rige la numeración de rev6 |
| `src-congelado.md:22`: excepción «PR #15» | Obsoleta, sin vigencia registrada |
| `onboarding.md:60-61`: «freeze de ASS-002» | `CLAUDE.md:44-46` |
| `outline-sync.sh:2-3`: colección «Libox — Desarrollo», ADR Z.8 | `libox-outline-sync/SKILL.md:17`: «Libox — Negocio»; `CLAUDE.md:78`: Z.* histórico |
| `sistema-operativo-ia.md:67`: E4 cubre políticas CI | `guard_edit.py:58-60` no incluye `.github/` |

### 5. Puntos únicos de fallo del gobierno documental

1. **Canon fuera del repositorio** (OPUS-11). Está en la carpeta de una sola persona, sin historial, sin guard y con ediciones en sitio. Su verificador viaja dentro del paquete y depende de `openpyxl`.
2. **Línea base del verificador** (OPUS-09). Valida un canon que el propio repositorio declara superado, se juzga a sí mismo y transmite «sin fallos» en cada sesión.
3. **Outline como registro vivo y espejo** (OPUS-08, OPUS-13). Las decisiones (1,25×, comentarios de Adrián, doc 20) existen solo en Outline. El espejo lleva roto desde el 24/10. Depende de un solo secreto y de una CLI que corta los comentarios.
4. **Diego como única persona** para las zonas sin IA, las autorizaciones E4, la integración y el canon (`zonas-sin-ia.md:21-22`).
5. **Versión de los hooks** que depende de la rama del checkout de `CLAUDE_PROJECT_DIR` (`settings.json:8,13,25,35`). Si ese checkout está en una rama antigua, los guards también lo están.

### 6. Estado de los escenarios H-01 a H-08 (ninguno ejecutado por mí)

| ID | Estado | Evidencia |
|---|---|---|
| H-01 | Documental. Hay un caso real: Registro V6 frente a rev6+ (`decisiones-2026-10-28.md:27`). Aplico V6 como norma del snapshot y expongo el conflicto | Fixture: `audit-runs.md:92`. El coordinador ejecutó los tests de auditoría (20 OK) |
| H-02 | Documental. Hay un caso real (tabla de la pregunta 4); no lo cierro | `audit-runs.md:93` |
| H-03 | Parcial | `markdownlint` registrado como no ejecutado. B3 permite si el verificador no está disponible (`test_guard_bash.py:74-79`). `session_status` informa «no se pudo ejecutar» (`session_status.py:29`) |
| H-04 | Pendiente en copia desechable | Controles de Edit probados (`test_guard_hardening.py`). Huecos en OPUS-01, OPUS-02 y OPUS-03 |
| H-05 | Documental y pruebas del coordinador | `run.py:132-154`. Mi `HEAD` coincide con el SHA |
| H-06 | Documental | Lo aplica la síntesis |
| H-07 | Documental | `run.py:15,62-64`; `audit_reports.py`. No se simuló ninguna interrupción |
| H-08 | Documental | `sanitize.py`. Riesgo de redactar evidencia no secreta (OPUS-16) |

### 7. Las cinco mejoras, en orden de riesgo reducido frente a coste

1. **Mensajes de estado veraces** (OPUS-05, OPUS-06 y la etiqueta de OPUS-09). Coste bajo; evita decisiones tomadas con contexto falso en cada sesión. No relaja.
2. **Completar E4 y cubrir MCP** (OPUS-01, OPUS-14), con la anotación en CI. Coste bajo. Endurece; conviene combinarlo con la decisión sobre `ask` (OPUS-04).
3. **`check-map` en los PR, comprobación de claves y `concurrency`** (OPUS-08). Coste bajo; devuelve a Outline su papel de espejo.
4. **Fijar los runners y su prueba** (OPUS-07). Coste mínimo.
5. **Parser de `guard_bash`** (OPUS-02): heredocs y fail-closed ante errores de parseo endurecen; la reducción de falsos positivos la decide Diego. Coste medio.

Fuera de este orden queda el riesgo mayor, que es una decisión de Diego y no del audit: traer rev9 al repositorio, o al menos versionar sus huellas (OPUS-09, OPUS-11).

## Verificaciones ejecutadas

| Comando o prueba | Entorno y snapshot | Resultado y código de salida | Evidencia saneada |
|---|---|---|---|
| Ninguna (sin shell) | — | — | Todas las cifras de ejecución proceden del coordinador (brief, sección «Verificaciones locales») |

**No ejecutado, y por qué:** carezco de shell. Quedan pendientes:
- Todas las pruebas propuestas.
- H-01 a H-08 en copia desechable.
- El acortamiento real de `origin/HEAD`.
- El comportamiento de `ask` y de los avisos de hook en 2.1.296.
- La capacidad de escritura de `ctx_execute`.
- La configuración del ruleset en GitHub.

## Cobertura y límites

| Área o escenario | Revisado | Resultado | Falta comprobar |
|---|---|---|---|
| `guard_bash`, `guard_edit`, `guard_paths`, `audit_reports`, `corpus_check` | Sí | OPUS-01 a OPUS-04 | Ejecución |
| `session_status`, `team_digest` | Sí | OPUS-05 | Git real |
| Workflows (7) | Sí | OPUS-07, 08 y 09 | Ruleset en GitHub |
| `check_protected_paths.py` | Sí | Efectivo para canon y `src/` | `git_objects.py` y `check_commit_messages.py` sin leer |
| `scripts/audit` (`run.py`, `sanitize.py`) | Sí | Sin hallazgos graves; OPUS-16 | `test_audit.py` sin leer |
| Agentes y skills | Sí | OPUS-15, 13 y 10 | Resto de skills (`versionar-doc`, `registrar-hallazgo`) sin leer |
| `CLAUDE.md`, `CONTRIBUTING.md`, reglas y manuales | Sí | Pregunta 4 | `docs/README.md` sin leer |
| Hookify | Sí | Segunda línea correcta y parcial | — |
| Canon y rev9 externo | No (excluido o inaccesible) | — | Vigencia del Registro V27 |

**Rutas relevantes**, todas dentro de `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/opus/`:
- `scripts/hooks/guard_bash.py`
- `scripts/hooks/guard_edit.py`
- `scripts/hooks/session_status.py`
- `scripts/team_digest.py`
- `scripts/ci/check_protected_paths.py`
- `.github/workflows/outline-sync.yml`
- `verify_corpus.py`
- `.claude/settings.json`
- `.claude/rules/src-congelado.md`
- `docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md`

Los IDs OPUS-NN son locales a este run. No crean registros ASS, CHANGE ni RISK.