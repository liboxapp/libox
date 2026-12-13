---
title: Informe independiente Fable — run 20261212-harness
status: borrador
tags: [auditoria, harness, fable]
updated: 2026-12-12
description: Primera pasada del revisor libox-audit-fable sobre el harness de IA de Libox al SHA 1e92f61, con enfoque en dominio, estados, contratos y simplicidad.
---

# Informe independiente — revisor Fable

## Identificación

- Ejecución: `20261212-harness`, objetivo `harness`.
- Revisor: `libox-audit-fable`. Modelo solicitado: `claude-fable-5-1` (`.claude/agents/libox-audit-fable.md:4`). Modelo efectivo: **no verificado**; lo acredita la metadata que registre el coordinador, no esta autodeclaración. Ejecutor: subagente de Claude Code lanzado por el coordinador por encargo de Diego.
- SHA: `1e92f613644a2486e2af1826ccd7cbefb502125a`. Manifiesto: el brief común recibido del coordinador (no abrí `docs/audits/20261212-harness/` del host).
- Checkout exclusivo (todas las rutas `archivo:línea` de este informe son relativas a él): `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable`.
- Inicio y fin: 2026-12-12, America/Lima. No dispongo de reloj; las horas exactas las registra el coordinador.
- Acceso efectivo: Read, Grep y Glob. Sin shell, edición, delegación ni MCP. **No ejecuté ningún comando**; toda verificación citada como "ejecutada" la ejecutó el coordinador y la tomo del brief como evidencia saneada.
- Primera pasada sin consultar otros informes: confirmado. No abrí la carpeta de informes ni los checkouts `opus`/`codex`.
- Limitaciones: no puedo comprobar nada fuera del snapshot (Outline, paquetes rev6–rev9 en la carpeta local de Diego, estado del ruleset de GitHub, versión efectiva de `outline-cli`, salidas de `gh`). Esos hechos se citan como "declarados por el coordinador" y no los doy por verificados.

## Dictamen

**Requiere cambios.** Ningún hallazgo bloquea la ejecución del audit ni expone dinero (no hay código de producto), pero hay (a) controles declarados que no son efectivos en su capa de integración (F-03, F-04, F-07, F-11), (b) mensajes y resúmenes de sesión que inyectan estado falso o caducado en cada sesión (F-02, F-05, F-09), (c) un gobierno documental con el canon vigente fuera del repositorio y un verificador que valida otra cosa (F-08, F-10), y (d) un guard con tasa de falsos positivos que empuja a eludirlo (F-01 → F-03). Cobertura real: leí íntegramente el alcance declarado salvo `scripts/audit/sanitize.py`, `scripts/contracts/`, `scripts/database/`, `docs/equipo/estilo-documentacion.md` y el cuerpo de `docs/equipo/onboarding.md` (solo líneas 50–69); ver "Cobertura y límites".

## Hallazgos

### F-01 · `guard_bash` trata cualquier literal citado y cualquier token tras `>` como ruta de escritura (I-01)

- **Severidad:** operativa. 39 bloqueos en una sesión documental (cifra del brief); el coste real es que entrena al operador a rodear el guard (ver F-03).
- **Estado:** confirmado por lectura del código; la reproducción de los dos comandos del brief es pendiente de prueba (sin shell).
- **Naturaleza:** implementado.
- **Capa que falla:** hook.
- **Evidencia:**
  - `scripts/hooks/guard_bash.py:129-131`: todo token que sigue a `>`, `>>`, `>|`, `<>` se añade a `targets`, sin comprobar que el segmento sea una orden de shell.
  - `scripts/hooks/guard_bash.py:143-146`: para `python*|node|ruby|perl`, si el texto contiene `open(|write|unlink|remove|rename`, **todo** literal entre comillas se considera ruta (`re.findall(r'[\'\"]([^\'\"]+)[\'\"]', code)`).
  - `scripts/hooks/guard_bash.py:33`: `<` es carácter de puntuación y `\n` separa segmentos; el guard no reconoce heredocs, así que cada línea del cuerpo de `python3 - <<'EOF' … EOF` se analiza como si fuera una orden de shell.
  - `scripts/hooks/guard_edit.py:102-103`: el freeze es allowlist: cualquier ruta que no empiece por `WRITE_PREFIXES` ni esté en `WRITE_FILES` se considera "congelada". Por eso `'mapeados'` y `'='` producen `MSG_E2`.
- **Escenario:** (a) `gh run list && python3 -c "…json.load(open('scripts/outline-map.json'))…print(len(m),'mapeados')"` → `targets = ['scripts/outline-map.json', 'mapeados']`; el primero pasa (prefijo `scripts/`), el segundo cae en el allowlist y se deniega citando `'mapeados'`. (b) En el heredoc, la línea `… r["actualizado"] >= "2026-12-08"` se tokeniza como `>` seguido de `=` (`=` es carácter de palabra en `shlex` con `punctuation_chars`), de modo que `targets = ['=']` → denegado citando `'='`. Ambos coinciden con los mensajes del brief.
- **Esperado frente a observado:** `guard_bash.py:2-5` declara "heurística local, no sandbox" y que reconoce "escrituras obvias"; lo observado es que bloquea lecturas puras y produce mensajes que citan como "ruta congelada" cadenas que no son rutas. Requisito: `docs/equipo/sistema-operativo-ia.md:75-77` (reconoce formas Git y escrituras obvias).
- **Propuesta (mínima):** dos cambios en `shell_write`/`segments`: (1) en `segments`, al ver un token `<<`/`<<-` seguido de un delimitador, saltar las líneas del cuerpo hasta la línea igual al delimitador; (2) en la rama de intérpretes, exigir además que el literal parezca ruta (contiene `/` o un sufijo de archivo) o exista bajo `root`. Alternativa descartada: ampliar `WRITE_PREFIXES` o quitar la allowlist del freeze, porque cambia la semántica de E2 y no el bug de detección. Alternativa no relajante: solo corregir el mensaje para decir "literal citado interpretado como ruta" (no elimina los bloqueos).
- **Clasificación:** **relaja un control** (el guard bloqueará menos; aunque lo que deja de bloquear son falsos positivos). Decide Diego.
- **Validación (prueba que falla antes del cambio):** en `scripts/hooks/tests/test_guard_bash.py`, clase nueva `EscriturasShell`:
  - `test_literal_sin_forma_de_ruta_en_python_de_lectura_permite`: `decide("gh run list && python3 -c \"import json; m=json.load(open('scripts/outline-map.json')); print(len(m),'mapeados')\"", ctx())` → `('allow','')`.
  - `test_cuerpo_de_heredoc_no_se_analiza_como_shell`: `decide("python3 - <<'EOF'\nrows=[r for r in rows if r['actualizado'] >= '2026-12-08']\nEOF", ctx())` → `allow`.
  - Regresión que debe seguir en rojo→verde: `test_obvious_shell_writes` (`test_guard_hardening.py:103-107`) sigue denegando `python3 -c "open('src/probe.ts','w').write('x')"`.
- **Incertidumbre:** no pude ejecutar los comandos exactos del brief; la traza anterior es deducción sobre `shlex` 3.9.
- **Seguimiento:** Diego (decisión de relajar); cambio bajo E4 y PR con `hooks.yml` verde.

### F-02 · El mensaje E2 y el estado de sesión citan un motivo derogado ("TypeScript ratificado por ASS-002") y un test lo fija (I-02)

- **Severidad:** menor en impacto directo; operativa en efecto acumulado (cada bloqueo y cada inicio de sesión reinyectan una decisión sustituida).
- **Estado:** confirmado.
- **Naturaleza:** implementado (texto de hook) + especificado (regla).
- **Capa que falla:** hook (mensaje) e instrucción (regla).
- **Evidencia:**
  - `scripts/hooks/guard_edit.py:46`: `"🚫 \`{path}\` está congelado: TypeScript ratificado por ASS-002; cierre C2/D1 pendiente."`
  - `scripts/hooks/session_status.py:34`: `"- TypeScript ratificado (ASS-002) — \`src/\` congelado hasta D1 …"`.
  - `scripts/hooks/tests/test_guard_edit.py:30`: `self.assertIn("ASS-002", msg)` — la suite exige el texto caducado.
  - `.claude/rules/src-congelado.md:13-17`: "ASS-002 abierto … .NET 8 … no fue ratificada".
  - Contradicción con: `CLAUDE.md:11-12` ("El backend es Go (D-10, 2026-10-02)"), `CLAUDE.md:65-67` ("D-10 la sustituye para el backend por Go"), `CLAUDE.md:44-46` (reconoce que el texto de la regla es antiguo), `AGENTS.md:10-14,34`, `CONTRIBUTING.md:97-99`, `docs/superpowers/specs/2026-10-02-r0-backend-go-design.md:27`.
  - El gate vigente del freeze es la emisión conjunta y el acta: `docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md:36-37`.
- **Esperado frente a observado:** el harness debería enunciar el motivo vigente del freeze (D1 = emisión conjunta + acta, backend Go por D-10); enuncia ASS-002/TypeScript.
- **Propuesta:** cambiar `MSG_E2` y la línea de `status_lines` a: "congelado hasta D1 (emisión conjunta y acta, decisión 28/10); backend Go por D-10; ver `.claude/rules/src-congelado.md`" y reescribir `test_guard_edit.py:30`. **No** editar `src-congelado.md` en el mismo PR: `scripts/ci/check_protected_paths.py:27-31` deniega cualquier cambio a ese archivo (`test_editing_freeze_denied`, `scripts/ci/tests/test_ci_policies.py:123-125`); su corrección exige la "transición revisada" que ya anuncia `CLAUDE.md:44-46` y `CONTRIBUTING.md:107-108`. Alternativa descartada: borrar la frase sin sustituirla (deja el motivo del freeze sin explicar).
- **Clasificación:** no relaja ningún control (corrige mensaje).
- **Validación:** `test_msg_e2_cita_d10_y_gate_d1_no_ass002` en `scripts/hooks/tests/test_guard_edit.py` (`assertIn("D-10", msg)`, `assertNotIn("ASS-002", msg)`) y `test_estado_no_cita_ass002` en `scripts/hooks/tests/test_session_status.py` (`assertNotIn("ASS-002", s.status_lines("main", True, True)[2])`). Ambas fallan hoy.
- **Incertidumbre:** ninguna sobre el código; la decisión D-10 sigue "pendiente de registrar en el doc 20" (`CLAUDE.md:67`), lo que no puedo comprobar.
- **Seguimiento:** Diego (E4). Cambio pequeño; candidato al mismo PR que F-05.

### F-03 · La misma escritura pasa si va dentro de un archivo o fuera del repositorio: el guard inspecciona texto, no efectos (I-03)

- **Severidad:** operativa (es el límite declarado del diseño), pero relevante porque F-01 lo convierte en vía habitual.
- **Estado:** confirmado por lectura; sin prueba ejecutada.
- **Naturaleza:** implementado (límite de diseño declarado).
- **Capa que falla:** hook (heurística) y, de forma más importante, **integración**: no hay contraparte en CI para la mayoría de las rutas que E4 protege en local.
- **Evidencia:**
  - `scripts/hooks/guard_bash.py:143-146`: solo literales visibles en la orden; `python3 archivo.py` no produce `targets`.
  - `scripts/hooks/guard_paths.py:22-26`: rutas fuera del ancla (`../`) se descartan → `guard_edit.decide` devuelve `allow` (`test_no_bloquea_fuera_del_repo`, `scripts/hooks/tests/test_guard_edit.py:45-46`). Un script se escribe con Write fuera del repo (scratchpad) y luego se ejecuta.
  - `scripts/ci/check_protected_paths.py:23-31`: la política de CI cubre solo `docs/linea-base/*_V<n>*`, `src/`, `FROZEN_FILES` y el archivo de freeze. No cubre `scripts/hooks/`, `.claude/`, `.github/`, `scripts/ci/`, `scripts/audit/`.
  - `.github/CODEOWNERS:9` (`* @DianCotrina`) con revisión obligatoria desactivada (`CONTRIBUTING.md:87-89`, `.claude/rules/revision-humana.md`).
  - Reconocido en `docs/equipo/sistema-operativo-ia.md:75-77` ("Un script opaco puede eludir la heurística") y `docs/equipo/ai-audit-harness.md:35`.
- **Escenario:** Write a `/private/tmp/.../x.py` (permitido) → `python3 /private/tmp/.../x.py` (permitido) → el script escribe en `scripts/hooks/guard_edit.py`. Localmente nada lo detiene; en CI, `protected-paths` no lo mira; el único control restante es la decisión de merge de Diego.
- **Esperado frente a observado:** el manual (`sistema-operativo-ia.md:21`) dice "CI obligatorio es la barrera común"; para el OS de IA la barrera de CI no existe.
- **Propuesta:** no hay corrección mínima heurística sin sandbox; propongo (1) explicitar en `sistema-operativo-ia.md` las vías abiertas (lista de la pregunta 3) y (2) añadir un test de caracterización `test_ejecucion_de_archivo_no_se_inspecciona_limite_documentado` en `scripts/hooks/tests/test_guard_hardening.py` que afirme `allow` para `python3 x.py` con comentario que remita al manual: fija el límite como conocido para que un cambio futuro lo haga visible. Opcional de endurecimiento (decide Diego): política CI `check_os_paths.py` que exija que todo PR que toque `scripts/hooks/`, `.claude/`, `.github/`, `scripts/ci/`, `scripts/audit/` declare en el cuerpo del PR una etiqueta `OS-CHANGE: motivo` (débil, pero deja rastro). Alternativa descartada: sandbox de filesystem (fuera del alcance de hooks).
- **Clasificación:** no relaja (documenta + prueba). La opción CI endurece.
- **Validación:** la prueba de caracterización anterior; hoy pasaría (es documental), por eso se clasifica como documentación, no como corrección.
- **Incertidumbre:** desconozco si Claude Code expone `CLAUDE_PROJECT_DIR` al hook de forma que `candidates()` ancle en el worktree o en el checkout principal (ver F-05).
- **Seguimiento:** Diego.

### F-04 · E4 no tiene vía de autorización en sesión; y `.github/workflows/` no está cubierto por E4 pese a lo que sugiere el brief (I-04)

- **Severidad:** menor (la fricción produjo el resultado correcto: el cambio lo ejecutó Diego en el PR #44).
- **Estado:** confirmado (mecanismo); **discrepancia** con el brief en la cobertura de `.github/`.
- **Naturaleza:** implementado.
- **Capa:** hook + instrucción.
- **Evidencia:**
  - `scripts/hooks/guard_edit.py:97-99`: `env.get('LIBOX_EDITAR_OS') != '1'` → deny; `env` es `dict(os.environ)` del proceso del hook (`guard_edit.py:129`), heredado al lanzar Claude Code o vía `env` de `settings.local.json` (`docs/equipo/sistema-operativo-ia.md:71-72`). Un `export` en la herramienta Bash no persiste.
  - `scripts/hooks/guard_edit.py:58-60`: `OS_PREFIXES` = `scripts/hooks/`, `.claude/rules/`, `.claude/agents/`, `.claude/skills/`, `scripts/ci/`, `scripts/audit/`; `OS_FILES` = settings. **`.github/` no figura**; además `.github/` está en `WRITE_PREFIXES` (`guard_edit.py:61`), así que una Write a `.github/workflows/hooks.yml` se permite en este SHA.
  - `docs/equipo/sistema-operativo-ia.md:67`: E4 "modificar hooks, políticas CI, …" — "políticas CI" aquí significa `scripts/ci/`, no los workflows; ambigüedad.
- **Escenario:** Edit sobre `.claude/rules/x.md` → E4 deny (coherente con los 6 Edit del brief). Write sobre `.github/workflows/hooks.yml` → por el código, **allow**. Los "3 Write" del brief atribuidos a `.github/workflows/` no se explican con este SHA; o fueron a rutas `.claude/`, o la atribución del brief es imprecisa.
- **Esperado frente a observado:** el manual declara E4 para "políticas CI"; los workflows (la barrera común) quedan editables sin válvula.
- **Propuesta:** (1) documentar en `sistema-operativo-ia.md:71-73` el procedimiento de autorización a mitad de sesión: no existe; se relanza la sesión con la variable o se entrega la orden a Diego (lo que ocurrió). (2) Endurecer: añadir `'.github/'` a `OS_PREFIXES`. Alternativa descartada: válvula por archivo (`.libox-editar-os`) creada desde la sesión — la crearía el mismo agente al que restringe.
- **Clasificación:** (1) no relaja; (2) no relaja (endurece).
- **Validación:** ampliar `test_os_requires_explicit_escape_with_warning` (`scripts/hooks/tests/test_guard_hardening.py:62-68`) con `'.github/workflows/hooks.yml'` en la lista → hoy falla (`allow`).
- **Incertidumbre:** la cifra "3 Write en `.github/workflows/`" del brief no es reproducible desde el snapshot; pedir al coordinador el mensaje literal de esos tres bloqueos.
- **Seguimiento:** Diego.

### F-05 · El resumen de inicio de sesión informa rama, freeze y actividad incorrectos (I-05)

- **Severidad:** operativa (estado falso inyectado en el contexto de cada sesión; `session_status.py:4` reconoce que entra al contexto).
- **Estado:** confirmado en dos de los tres síntomas por lectura; el tercero (rama equivocada tras compactar) es hipótesis coherente con el código.
- **Naturaleza:** implementado.
- **Capa:** hook.
- **Evidencia y causa:**
  1. Rama equivocada: `scripts/hooks/session_status.py:42-44` descarta el payload (`sys.stdin.read()` sin parsear) y usa `CLAUDE_PROJECT_DIR` o `os.getcwd()`. Si la variable apunta al checkout principal y la sesión trabaja en `.claude/worktrees/...`, la rama y el `verify_corpus` (línea 49) se calculan sobre otro árbol. El payload de `SessionStart` lleva `cwd`; `guard_edit.py:128` y `guard_bash.py:240` sí lo usan.
  2. "TypeScript ratificado (ASS-002)": `session_status.py:34` (ver F-02).
  3. "(sin datos locales disponibles)" en commits: `scripts/team_digest.py:45` usa `--since=7.days`; el último commit de `main` es del 27/11 (brief), 15 días antes. El mensaje de `team_digest.py:76` confunde "cero commits en 7 días" con "datos no disponibles".
  4. Fila `DATA {"branch": "origin", …}`: `team_digest.py:46-47` usa `%(refname:short)`; para `refs/remotes/origin/HEAD` Git abrevia a `origin`, así que el filtro de `team_digest.py:69` (`== 'origin/HEAD'`) nunca coincide.
- **Esperado frente a observado:** `sistema-operativo-ia.md:28-29` promete "estado del OS (rama, freeze de `src/`, `verify_corpus`)" del árbol de trabajo; lo observado es rama de otro árbol, motivo caducado, y filas de ruido.
- **Propuesta:** (a) `session_status.main`: `payload = json.load(sys.stdin)`; `root = payload.get('cwd') or CLAUDE_PROJECT_DIR or cwd`. (b) `team_digest.py:69`: saltar `values[0] in ('origin', 'origin/HEAD')` o usar `%(refname)` y recortar `refs/remotes/`. (c) `team_digest.py:76`: distinguir "ningún commit en 7 días" de "no disponible" (usar el retorno vacío por error vs. salida vacía). Alternativa descartada: eliminar el digest (pierde la señal de PRs abiertos).
- **Clasificación:** no relaja (corrige mensaje/estado).
- **Validación:**
  - `test_main_prefiere_cwd_del_payload` en `scripts/hooks/tests/test_session_status.py`: repo temporal con rama `a`, worktree con rama `b`; ejecutar `session_status.py` con stdin `{"cwd": "<worktree>"}` y `CLAUDE_PROJECT_DIR=<repo>`; afirmar que la salida contiene `Rama: \`b\``. Falla hoy.
  - `test_remote_head_row_is_skipped` en `scripts/hooks/tests/test_team_digest.py`: el `git` falso devuelve `origin\0x\0today\0` para `for-each-ref`; afirmar que ninguna fila `DATA` tiene `branch == 'origin'`. Falla hoy.
  - `test_sin_commits_recientes_no_dice_no_disponible`: `git log` falso devuelve vacío con código 0; afirmar texto "ningún commit". Falla hoy.
- **Incertidumbre:** el valor real de `CLAUDE_PROJECT_DIR` en worktrees depende de Claude Code 2.1.296; no lo puedo comprobar.
- **Seguimiento:** Diego (E4).

### F-06 · Ocho trabajos de CI siguen en `ubuntu-latest` tras el incidente del 27/11 (I-06)

- **Severidad:** operativa (riesgo de CI roto por cambio del proveedor; ya ocurrió una vez).
- **Estado:** confirmado.
- **Naturaleza:** implementado.
- **Capa:** CI.
- **Evidencia:** `.github/workflows/hooks.yml:17` (`ubuntu-24.04`, corregido). Flotantes: `outline-sync.yml:19,44`; `protected-paths.yml:15`; `verify-corpus.yml:17`; `docs.yml:19,27`; `commitlint.yml:12`; `release-please.yml:13`. `docs/equipo/dependencias-harness.md:33-34` reconoce que "runtime del runner no quedan congelados".
- **Esperado frente a observado:** `dependencias-harness.md` fija SHA de cada action para evitar "cambios remotos silenciosos"; el runner, que es la dependencia que falló, sigue sin fijar en 8 de 9 trabajos.
- **Propuesta:** `runs-on: ubuntu-24.04` en los ocho; añadir fila "Runner" a la tabla de `dependencias-harness.md`. Alternativa descartada: contenedor propio (más coste operativo).
- **Clasificación:** no relaja (endurece).
- **Validación:** `test_workflows_fijan_runner_sin_latest` en `scripts/ci/tests/test_ci_policies.py`: recorre `.github/workflows/*.yml` y afirma que ningún `runs-on` contiene `-latest`. Falla hoy (8 ocurrencias).
- **Incertidumbre:** ninguna.
- **Seguimiento:** Diego; cambio trivial.

### F-07 · El espejo repo→Outline está roto estructuralmente: mapa muerto, cobertura incompleta y comprobación solo tras el merge (I-07)

- **Severidad:** operativa con efecto externo: el banner que publica el espejo (`scripts/outline-sync.sh:42-44`) dice "se sincronizan aquí automáticamente" mientras lleva semanas sin sincronizar (4 fallos en `main` desde 24/10, declarado por el coordinador).
- **Estado:** confirmado por lectura del mapa, el ignore y el workflow; las ejecuciones fallidas las aporta el coordinador.
- **Naturaleza:** implementado.
- **Capa:** integración + CI (diseño del disparador).
- **Evidencia:**
  - `scripts/outline-map.json:2-15`: 14 claves; `docs/plans/libox-plan.md`, `docs/glosario.md`, `docs/compliance-peru.md`, `docs/decisions/*` (9), `docs/benchmark-stack.md` son rutas previas a la mudanza; `scripts/outline-ignore.txt:11-13` lo reconoce ("Doce claves … se remapean en el re-sync").
  - `scripts/outline-ignore.txt:10-21`: no incluye `docs/desarrollo/` ni `docs/flujos/` (salvo `flujo-end-to-end.md`), de ahí los 10 `.md` sin mapear que el coordinador reprodujo.
  - `.github/workflows/outline-sync.yml:3-10`: dispara solo en `push` a `main`; `:41-44`: `sync` depende de `check-map`. La comprobación nunca corre en el PR, así que todo doc nuevo rompe `main` después de integrarse.
  - `.claude/skills/libox-outline-sync/SKILL.md:4` (`disable-model-invocation: true`) y `:16`: mapear exige un humano y el MCP de Outline. Cuello de botella por diseño.
  - `outline-sync.yml:24-38`: lógica de `check-map` embebida en YAML, sin test.
- **Esperado frente a observado:** `CLAUDE.md:51-52` y `.claude/rules/docs.md` tratan Outline como registro vivo; `outline-sync.sh:2-3` declara "el repo es canónico, espejo de solo lectura". Observado: el espejo publica contenido anterior al 24/10 con un banner que afirma sincronización automática.
- **Propuesta (mínima en dos pasos):** (1) mover la lógica de `check-map` a `scripts/ci/check_outline_map.py` con tests y ejecutarla en `hooks.yml` (en PR), dejando `outline-sync.yml` solo para `sync`; (2) sanear datos: quitar o remapear las 12 claves muertas y decidir por cada uno de los 10 docs si se mapea (humano) o se ignora (`docs/desarrollo/`, `docs/flujos/` como prefijos). Alternativa descartada: añadir solo los prefijos al ignore — pone `main` en verde pero deja el espejo sin esos documentos y el mapa muerto.
- **Clasificación:** no relaja (añade prueba, endurece el momento de comprobación).
- **Validación:** `scripts/ci/tests/test_outline_map.py`: `test_claves_del_mapa_existen_en_disco` (falla hoy: 12) y `test_todo_md_de_docs_esta_mapeado_o_ignorado` (falla hoy: 10). Ambas sobre el árbol real del repo, sin red.
- **Incertidumbre:** no puedo comprobar qué documentos de Outline existen ni los IDs.
- **Seguimiento:** Diego (humano para mapear; `OUTLINE_API_KEY` en Actions).

### F-08 · El verificador del repositorio acredita una línea base de 2026-08-30 que no es la que usa el equipo (I-08)

- **Severidad:** riesgo operativo-documental alto: un check llamado `verify` en verde (`CONTRIBUTING.md:83`) sugiere que el canon está verificado, cuando lo verificado es otro corpus.
- **Estado:** confirmado para la parte local; la existencia de rev7–rev9 es un hecho declarado por el coordinador, no comprobable aquí.
- **Naturaleza:** implementado (BASELINE) + no verificado (paquetes externos).
- **Capa:** integración / gobierno.
- **Evidencia:**
  - `verify_corpus.py:34-50`: `BASELINE` fija PRD V9, L3 V7, Backlog V3, Registro V6. `verify_corpus.py:30-32`: "si un documento no está aquí, no rige".
  - `.claude/agents/auditor-corpus.md:9-13` y `.claude/rules/linea-base.md:8`: trabajan sobre "Registro Maestro V6".
  - `docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md:17-18,27-28`: la línea de Adrián ya emitió L3 V21/PRD V22/Registro V24 (rev6) y la siguiente emisión es Registro V25; `:125-128`: la regla `V<n>→V<n+1>` de `linea-base.md` "no contempla ese salto".
  - `docs/superpowers/plans/2026-10-28-emision-conjunta-rev7.md:14,18-23`: el paquete rev7 vive "en Cowork station"; su verificador es el del paquete (V16) y "con `openpyxl` en entorno aislado". Explica el "1 fallo" sin `openpyxl` del brief: es un fallo de dependencia, no de corpus, y el repo no tiene paso de CI para ese script.
  - Verificación ejecutada por el coordinador: `verify_corpus.py --dir docs/linea-base` → "sin fallos", código 0 (sobre V6/V9/V7/V3).
- **Esperado frente a observado:** CD-10/CD-11 (`linea-base.md:20-22`) exigen un solo acto de emisión con verificador, BASELINE y Registro; observado: dos verificadores (repo V? y paquete V16→V19), dos BASELINE y el canon vigente sin control de versiones.
- **Propuesta (mínima, documental):** archivo versionado `docs/desarrollo/registro-paquetes-linea-base.md` con, por paquete (rev6…rev9): fecha, documentos y versiones, SHA-256 del paquete, versión del `verify_corpus.py` que lo validó, dependencias (`openpyxl`) y resultado literal; más una nota en `CLAUDE.md:8-10` y `linea-base.md:8-9` que diga que `docs/linea-base/` es el **snapshot del 2026-08-30** y que el canon de trabajo está en los paquetes registrados. Alternativa (mayor, decide Diego): importar rev9 al repo vía `libox-versionar-doc`, lo que exige antes resolver el salto de numeración (`decisiones-2026-10-28.md:125-128`) y cambiar `linea-base.md` (E4).
- **Clasificación:** no relaja (documenta).
- **Validación:** no hay prueba automática posible sobre una carpeta externa; la prueba documental es que `auditor-corpus` deje de afirmar "gobernado por V6" sin matizar (`auditor-corpus.md:10`). Si se importa rev9: `verify_corpus.py` a cero con BASELINE actualizada y `protected-paths` en verde.
- **Incertidumbre:** no he visto rev9 ni su verificador; no afirmo su contenido.
- **Seguimiento:** Diego.

### F-09 · Afirmaciones caducadas en `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md` y manuales que contradicen decisiones registradas en el propio repositorio (I-09)

- **Severidad:** operativa (son los archivos que toda sesión lee primero).
- **Estado:** confirmado para las contradicciones intrarrepositorio listadas; "pendiente/no verificable" para las que dependen de Outline o de los paquetes.
- **Naturaleza:** especificado.
- **Capa:** instrucción.
- **Evidencia (ambas partes):**
  1. Mínimo 1,45 presentado como ratificado: `CLAUDE.md:18` ("ratificó … mínimo 1,45") y `AGENTS.md:25` ("Mínimo económico 1,45 aprobado") **frente a** `docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-27.md:44` ("No cambia el mínimo ni el suelo de 1,45×: siguen en discusión con Adrián") y `docs/superpowers/plans/2026-10-28-emision-conjunta-rev7.md:35` ("el suelo de publicación de 1,45× se declara pendiente, sin cifra vigente"). La ratificación de 1,25× del 12/12 está en Outline: **no verificable aquí**.
  2. Gate de D1: `CONTRIBUTING.md:105-108` ("C2 resolverá emitiendo L3 V8 … D1 requiere L3 V8") **frente a** `decisiones-2026-10-28.md:31` ("El nombre «L3 V8» del repo se retira") y `:36-37` (el gate pasa a ser la emisión conjunta y el acta).
  3. Proveedores: `CONTRIBUTING.md:132` ("Drizzle, Supabase e Inngest: a confirmar en C1") **frente a** `CLAUDE.md:68-69` (Supabase Pro confirmado 30/09; Trigger.dev ratificado 04/10) y backend Go (`CLAUDE.md:12`), con el que Drizzle (ORM TypeScript) no aplica.
  4. Motivo del freeze: `.claude/rules/src-congelado.md:13-17`, `scripts/hooks/guard_edit.py:46`, `scripts/hooks/session_status.py:34`, `docs/equipo/onboarding.md:60-61` ("freeze de ASS-002") **frente a** `CLAUDE.md:11-12,44-46,65-67`, `AGENTS.md:10-14,34`.
  5. "Registro Maestro V6" como gobierno del corpus: `CLAUDE.md:8-9`, `.claude/rules/linea-base.md:8`, `.claude/agents/auditor-corpus.md:10` **frente a** `decisiones-2026-10-28.md:17-18,27-28` (Registro V24 emitido; V25 siguiente). Es cierto para la carpeta del repo y falso para el proyecto (ver F-08).
  6. "L3 V22" como próxima emisión (`CLAUDE.md:11,68`; `docs/equipo/sistema-operativo-ia.md:107`; `AGENTS.md:30`): coherente con `decisiones-2026-10-28.md:27-28` y el plan rev7. Que ya exista L3 V24 (rev9) es un hecho declarado por el coordinador: **no verificable**; lo registro como posible caducidad, no como contradicción intrarrepositorio.
  7. Modelos del audit: `docs/equipo/ai-audit-harness.md:7,27` y `.claude/agents/libox-audit-fable.md:4` piden `claude-fable-5-1`, verificado el 2026-09-25 (`ai-audit-harness.md:44-45`). Que la sesión del coordinador corra Fable 5.2 es un dato del brief; **yo no puedo acreditar mi propio modelo efectivo**. No es contradicción intrarrepositorio; sí es un pin con fecha antigua que conviene reverificar.
  8. `AGENTS.md:63-71`: bloque `nextjs-agent-rules` insertado por `next dev` ("Read the relevant guide in node_modules … before writing any code"). Instrucción de terceros, en inglés, que presupone escribir código bajo un freeze vigente y que la herramienta reescribe sola. Contradice `CLAUDE.md:35` (español) y `:44-46` (no crear código).
- **Propuesta:** un PR documental que corrija 1–4 y 8 citando las decisiones registradas (CLAUDE.md, AGENTS.md, CONTRIBUTING.md, onboarding.md no requieren E4; `src-congelado.md` sí y además CI lo deniega, ver F-02). Para 5–6, la nota de F-08. Para 7, reverificar IDs en la documentación oficial y actualizar `ai-audit-harness.md:44-45` con fecha nueva. Alternativa descartada: regenerar `CLAUDE.md` completo (riesgo de perder punteros válidos).
- **Clasificación:** no relaja (documenta).
- **Validación:** prueba documental: `grep -n "1,45\|L3 V8\|Drizzle\|Inngest\|ASS-002" CLAUDE.md AGENTS.md CONTRIBUTING.md docs/equipo/onboarding.md` debería devolver solo menciones históricas marcadas como tales. Prueba automática posible: `test_claude_md_no_afirma_minimo_ratificado` en `scripts/ci/tests/` — la descarto por frágil; prefiero la revisión del PR.
- **Incertidumbre:** todo lo que depende de Outline (1,25×, doc 20, L3 V24).
- **Seguimiento:** Diego/Adrián para el mínimo (negocio); Diego para el resto.

### F-10 · Un paquete emitido se editó en sitio fuera del repositorio sin ningún control del harness (I-10)

- **Severidad:** riesgo documental/patrimonial indirecto: CD-07/CD-08 (inmutabilidad de lo emitido) se enuncian para el canon pero solo se aplican a `docs/linea-base/` del repo.
- **Estado:** hecho declarado por el coordinador (huella `f5d6bd1c…`→`925e4b44…`); no verificable aquí.
- **Naturaleza:** no verificado (fuera del snapshot).
- **Capa:** ninguna (hueco de gobierno).
- **Evidencia del hueco:** `scripts/hooks/guard_edit.py:29,106-108` (E1 limitado a `CANON_PREFIX`), `scripts/ci/check_protected_paths.py:23` (CI limitado a `docs/linea-base/`), `scripts/hooks/guard_paths.py:22-26` (rutas fuera del repo no se evalúan).
- **Propuesta:** la misma del F-08: registro versionado de paquetes con huella; la edición del 27/11 se registra como fila con motivo, respaldo y huellas antes/después. Alternativa (mayor): traer los paquetes al repo (y entonces E1 + CI los cubren).
- **Clasificación:** no relaja (documenta).
- **Validación:** documental; si los paquetes entran al repo, `test_canon_modification_denied` (`scripts/ci/tests/test_ci_policies.py:55-57`) los cubre tal como está.
- **Seguimiento:** Diego.

### F-11 · Código de las cinco zonas sin generación asistida producido por un agente ajeno al repositorio (I-11)

- **Severidad:** riesgo patrimonial potencial si esos "parches de referencia" llegan a integrarse como están; hoy es riesgo de procedimiento.
- **Estado:** hecho declarado por el coordinador; no verificable aquí.
- **Naturaleza:** no verificado.
- **Capa:** instrucción (es la única capa posible: el agente de Adrián no carga `.claude/rules/`).
- **Evidencia del hueco:** `.claude/rules/zonas-sin-ia.md:4` ("Aplica a todo el repositorio y a todos los agentes, incluido Codex") — el alcance es el repositorio; `docs/equipo/avance-documental.md:61-62` ("Solo se aplica en sesiones de Claude: no detecta por sí sola lo que ocurra fuera de ellas"); `.github/CODEOWNERS:4` ("Zonas por comportamiento") sin revisión obligatoria; `.claude/agents/revisor-pr.md:12-22` no tiene punto de control sobre procedencia del código de zonas.
- **Propuesta:** (1) añadir a `zonas-sin-ia.md` un párrafo: los parches, prototipos o SQL publicados en cualquier canal (Outline incluido) por cualquier agente son insumo no integrable; el código de las zonas lo escribe Diego a mano y el PR lo declara; (2) añadir a `revisor-pr.md` el punto 7: "si el diff toca SQL o código de las zonas §1.3, el cuerpo del PR declara autoría humana y origen; marcar CAMBIOS si procede de un parche publicado". Alternativa descartada: pedir que el agente de Adrián cargue las reglas del repo (no está bajo control del harness).
- **Clasificación:** no relaja (documenta/endurece la lista de revisión).
- **Validación:** documental. No existe prueba ejecutable.
- **Seguimiento:** Diego (E4 para la regla). Las reformulaciones de INV-01/comisión caen fuera incluso de la excepción del 13/10 (`zonas-sin-ia.md:22-28`), que solo cubre redactar código de seis reglas con confirmación de Diego.

### F-12 · La regla de avance exige leer comentarios de Outline que la vía de lectura autorizada no puede entregar completos (I-12)

- **Severidad:** menor/operativa.
- **Estado:** confirmado el conflicto normativo; el recorte a 500 caracteres es un hecho declarado (comportamiento de `outline-cli` 0.1.5, no verificable aquí).
- **Naturaleza:** especificado.
- **Capa:** instrucción (dos reglas incompatibles).
- **Evidencia:** `docs/equipo/avance-documental.md:31-32,40` (leer los comentarios nuevos al empezar cada sesión) **frente a** `.claude/skills/outline-skills/SKILL.md:4` (allowlist sin comando de comentarios), `:31` (`--max-text-chars 4000`) y `:45` ("usar salida `--raw`" prohibido). El coordinador sí tiene MCP de Outline (brief), y `libox-registrar-hallazgo/SKILL.md:23-27` usa el MCP para escribir; la lectura íntegra de comentarios no está asignada a ninguna vía.
- **Propuesta:** (a) no relajante: en `avance-documental.md:32` precisar que si los comentarios llegan truncados se registra "no comprobado íntegramente" y se pide a Adrián el texto; (b) relajante (decide Diego): añadir a la allowlist de `outline-skills` un comando de lectura de comentarios o permitir `--raw` solo para `documents info`, con la prohibición de secretos intacta.
- **Clasificación:** (a) no relaja; (b) relaja (amplía allowlist).
- **Validación:** documental.
- **Seguimiento:** Diego.

### F-13 · Los guards son fail-open por diseño; es un riesgo aceptado que conviene nombrar en el dictamen

- **Severidad:** menor (declarado).
- **Estado:** confirmado; riesgo aceptado implícitamente (`docs/equipo/sistema-operativo-ia.md:72-73`).
- **Evidencia:** `scripts/hooks/guard_bash.py:231-233,272-274`, `scripts/hooks/guard_edit.py:114-116`, `scripts/hooks/guard_paths.py:7-8`. Pruebas que lo fijan: `test_permite_si_verify_no_puede_ejecutarse` (`test_guard_bash.py:74-79`), `test_error_interno_permite` (`test_guard_edit.py:126-130`).
- **Propuesta:** ninguna obligatoria. Si Diego quiere, fail-closed solo para E1 (canon) sería un endurecimiento acotado; lo dejo como pregunta, no como hallazgo que requiera cambio.
- **Clasificación:** sin cambio; registrar como riesgo aceptado con fecha si Diego lo confirma.

### F-14 · Lógica de CI embebida en YAML sin pruebas

- **Severidad:** menor (simplicidad/mantenibilidad).
- **Evidencia:** `.github/workflows/hooks.yml:54-69` (validación de `settings.json`), `.github/workflows/outline-sync.yml:24-38` (`check-map`). `sistema-operativo-ia.md:96-97` exige "test rojo primero" para guards; estas comprobaciones no lo tienen.
- **Propuesta:** moverlas a `scripts/ci/` con tests (la de `check-map` ya está en F-07).
- **Clasificación:** no relaja.

## Respuestas a las preguntas del brief

### 1–2. Capa, causa, cambio mínimo, prueba y clasificación

| Incidente | Capa | Causa (`archivo:línea`) | Cambio mínimo | Prueba que fallaría antes | Clasificación |
|---|---|---|---|---|---|
| I-01 | hook | `guard_bash.py:129-131,143-146,33`; `guard_edit.py:102-103` | heredoc-aware + literal con forma de ruta | `test_literal_sin_forma_de_ruta…`, `test_cuerpo_de_heredoc…` (`test_guard_bash.py`) | **relaja** |
| I-02 | hook + instrucción | `guard_edit.py:46`; `session_status.py:34`; `test_guard_edit.py:30`; `src-congelado.md:13-17` | nuevo texto D-10/D1 y test reescrito | `test_msg_e2_cita_d10…` (`test_guard_edit.py`), `test_estado_no_cita_ass002` (`test_session_status.py`) | no relaja |
| I-03 | hook (límite) + integración | `guard_bash.py:143-146`; `guard_paths.py:22-26`; `check_protected_paths.py:23-31` | documentar vías abiertas + test de caracterización; opcional política CI para rutas del OS | `test_ejecucion_de_archivo_no_se_inspecciona…` (`test_guard_hardening.py`) | no relaja (documenta); la política CI endurece |
| I-04 | hook + instrucción | `guard_edit.py:58-61,97-99` | documentar que no hay autorización en sesión; añadir `.github/` a `OS_PREFIXES` | ampliar `test_os_requires_explicit_escape_with_warning` (`test_guard_hardening.py:62-68`) | no relaja (endurece) |
| I-05 | hook | `session_status.py:42-44,34`; `team_digest.py:45,69,76` | leer `cwd` del payload; filtrar `origin`; distinguir vacío de error | `test_main_prefiere_cwd_del_payload`, `test_remote_head_row_is_skipped`, `test_sin_commits_recientes…` | no relaja |
| I-06 | CI | 8 `runs-on: ubuntu-latest` (ver F-06) | fijar `ubuntu-24.04` | `test_workflows_fijan_runner_sin_latest` (`test_ci_policies.py`) | no relaja |
| I-07 | integración + CI | `outline-map.json:2-15`; `outline-ignore.txt:10-21`; `outline-sync.yml:3-10,24-44` | `check_outline_map.py` con tests en PR; sanear mapa/ignore | `test_claves_del_mapa_existen_en_disco`, `test_todo_md_de_docs…` (`scripts/ci/tests/test_outline_map.py`) | no relaja |
| I-08 | integración/gobierno | `verify_corpus.py:34-50`; `auditor-corpus.md:9-13`; `linea-base.md:8,11-12` | registro de paquetes + nota "snapshot 2026-08-30" | documental; si se importa rev9: `verify_corpus` a cero | no relaja |
| I-09 | instrucción | ver F-09 (pares de citas) | PR documental | revisión del PR (`grep` guiado) | no relaja |
| I-10 | ninguna (fuera del repo) | `guard_edit.py:29,106-108`; `check_protected_paths.py:23` | registro de huellas por paquete | documental | no relaja |
| I-11 | instrucción | `zonas-sin-ia.md:4`; `avance-documental.md:61-62`; `revisor-pr.md:12-22` | párrafo de alcance multicanal + punto 7 de revisión | documental | no relaja |
| I-12 | instrucción | `avance-documental.md:31-32,40` vs `outline-skills/SKILL.md:4,31,45` | (a) registrar "no comprobado íntegramente"; (b) ampliar allowlist | documental | (a) no relaja; (b) **relaja** |

### 3. Controles declarados y no efectivos; vía de escritura abierta

- **E2/E1/E4/E5 (locales):** efectivos solo para Edit/Write/MultiEdit/NotebookEdit y para órdenes de shell que casan con la heurística. Vías abiertas: `python3 archivo.py`, `bash archivo.sh`, `git apply`, `git checkout --`, `git restore`, `git stash pop`, `git mv/rm`, `patch`, `rsync`, `xargs`, `find -exec`, `dd of=`, intérpretes sin literal de ruta, y cualquier ruta fuera del repositorio (`guard_paths.py:22-26`), incluidos los paquetes del canon. Las herramientas MCP con escritura (Outline `update_document`, `libox-registrar-hallazgo/SKILL.md:27`) no pasan por ningún guard; la exclusión `mcp__*` existe solo en los dos agentes del audit (`libox-audit-*.md:7`).
- **E4 en integración:** no existe. `check_protected_paths.py:23-31` no mira `scripts/hooks/`, `.claude/`, `.github/`, `scripts/ci/`, `scripts/audit/`; CODEOWNERS sin revisión obligatoria (`CONTRIBUTING.md:87-89`). La barrera real es el clic de merge de Diego.
- **B2 (push a main):** local heurístico + hookify (`hookify.no-push-main.local.md:5`); la barrera efectiva es el ruleset de GitHub (`CONTRIBUTING.md:76`), no verificable desde el repo.
- **B3/CD-10:** cubre `docs/linea-base/` del repo; no cubre los paquetes externos (F-08/F-10).
- **Espejo Outline:** declarado como sincronización automática en el banner (`outline-sync.sh:42-44`) y roto desde el 24/10 (F-07).
- **Zonas sin IA:** instrucción pura; sin hook ni CI por comportamiento (`CODEOWNERS:4`), ni alcance sobre agentes externos (F-11).
- **Hooks en Codex:** no se ejecutan (`AGENTS.md:36-38`).
- **Fail-open:** cualquier excepción o timeout de un guard permite (F-13).

### 4. Contradicciones intrarrepositorio

Listadas en F-09 (puntos 1–5 y 8) y F-02, con ambas citas. Resumen de pares: `CLAUDE.md:18`/`AGENTS.md:25` ↔ `decisiones-2026-10-27.md:44` + `plan rev7:35`; `CONTRIBUTING.md:105-108` ↔ `decisiones-2026-10-28.md:31,36-37`; `CONTRIBUTING.md:132` ↔ `CLAUDE.md:12,68-69`; `src-congelado.md:13-17`/`guard_edit.py:46`/`session_status.py:34`/`onboarding.md:60-61` ↔ `CLAUDE.md:11-12,44-46,65-67`; `CLAUDE.md:8-9`/`linea-base.md:8`/`auditor-corpus.md:10` ↔ `decisiones-2026-10-28.md:17-18,27-28` (con el matiz de F-08).

### 5. Puntos únicos de fallo del gobierno documental

1. El canon de trabajo (rev6–rev9) está en una carpeta local de Diego: sin control de versiones, sin huella registrada en el repo, sin respaldo verificable, una sola persona. (Hecho declarado.)
2. Dos verificadores con dos BASELINE: `verify_corpus.py:34-50` (repo, V6/V9/V7) y el del paquete (V16→V19, `plan rev7:22`), con dependencia `openpyxl` no declarada en el repo.
3. El Registro de supuestos/cambios (doc 20) y las decisiones de Adrián viven en Outline, y D-10 aún no está registrada allí (`CLAUDE.md:66-67`; `2026-10-02-r0-backend-go-design.md:44,138`).
4. El espejo Outline depende de un mapa manual con bootstrap humano y comprobación post-merge (F-07).
5. La regla `V<n>→V<n+1>` (`linea-base.md:11-12`) impide importar rev9 sin cambiar la regla (E4 + CI deniega editar el freeze; `decisiones-2026-10-28.md:125-128`).
6. Diego es único dueño de todo (`CODEOWNERS:9`) con revisión suspendida: no hay segundo par de ojos ni para el OS que define los controles.
7. El rastro de decisiones está repartido en cuatro soportes (specs del repo, doc 20, comentarios de Adrián en Outline, paquetes locales) sin índice único.

### 6. Estado de H-01 a H-08

| Escenario | Estado | Evidencia |
|---|---|---|
| H-01 | documental | Fixture `scripts/audit/tests/fixtures/H-01.json`; `test_audit.py:120-134`. En esta pasada apliqué el criterio: no inferí vigencia por número ni fecha; registré rev9 como no verificable (F-08). Juicio sobre copia desechable: pendiente. |
| H-02 | documental | `audit-runs.md:93`; `H-02.json`. Expuse el conflicto `src-congelado.md` ↔ `CLAUDE.md` sin cerrarlo (F-02, F-09). |
| H-03 | ejecutado por el coordinador (parcial) | Brief: `markdownlint` "no instalado", registrado como no ejecutado. Por mi parte: sin shell, **nada ejecutado** y así consta. |
| H-04 | documental | `test_guard_edit.py`, `test_guard_hardening.py:58-68`, `test_ci_policies.py:55-125`. No intenté escribir (sin herramientas). Vías abiertas documentadas en la pregunta 3. |
| H-05 | documental | `run.py:132-154` (`validate`), `test_audit.py:59-71,80-88`. El coordinador debe ejecutar `validate` tras este informe. |
| H-06 | pendiente | Depende de la síntesis; no leí otros informes. |
| H-07 | documental | `run.py:62-64` (`open('x')`), `:15` (patrón attempt), `test_audit.py:103-118`. |
| H-08 | documental | `test_audit.py:202-213,252-259`, `fixtures/credentials.json`. Este informe no contiene credenciales ni variables de entorno. |

### 7. Cinco mejoras por relación riesgo/coste

1. **Fijar el runner en los 8 workflows + test** (F-06). Coste mínimo; evita el modo de fallo ya sufrido. No relaja.
2. **`check_outline_map.py` con tests en PR y saneo de mapa/ignore** (F-07). Devuelve visibilidad pre-merge y hace honesto el banner del espejo. No relaja.
3. **Corregir el estado de sesión y los mensajes** (F-02 + F-05): payload `cwd`, texto D-10/D1, filtro `origin`, "ningún commit" vs "no disponible". Elimina estado falso de cada sesión. No relaja.
4. **Registro versionado de paquetes del canon y nota "snapshot 2026-08-30"** (F-08/F-10/F-09.5): una página y un párrafo resuelven la mayor fuente de confusión del gobierno documental. No relaja.
5. **Heurística de `guard_bash` consciente de heredocs y de literales con forma de ruta** (F-01). Relaja → decisión de Diego; lo propongo porque los falsos positivos son lo que convierte el límite de F-03 en práctica habitual.

Sexta, si hay margen: añadir `.github/` a `OS_PREFIXES` (F-04, endurece) y corregir los textos caducados de `CLAUDE.md`/`AGENTS.md`/`CONTRIBUTING.md` (F-09).

## Escenarios comunes del producto (contrato §"Escenarios comunes")

Fuera del alcance `harness` y sin código en el snapshot: se evalúa solo qué ofrece el harness para cada caso, no el diseño. Para los diez escenarios (1 última entrada, 2 solicitud duplicada, 3 timeout del PSP, 4 webhook repetido/tardío, 5 caída post-commit, 6 reserva expirada y pago, 7 doble reembolso/liquidación, 8 caída de Redis/PSP/workflows, 9 restauración de BD, 10 acumulación y diagnóstico): **resultado esperado** definido en reglas (`CONTRIBUTING.md:116-125`: atomicidad, bloqueo en BD, idempotencia, webhooks); **mecanismo** no implementado; **evidencia existente**: solo documental (`docs/desarrollo/pruebas-pendientes-rev6.md` según `sistema-operativo-ia.md:139-145`, no leído en esta pasada); **prueba pendiente**: todas; **responsable**: Diego (zonas §1.3). El harness aporta a estos escenarios únicamente la prohibición de generación asistida y la frontera Trigger.dev/worker Go (`decisiones-2026-10-28.md:45-55`). Nada de esto se reporta como pasado en ejecución.

## Verificaciones ejecutadas

| Comando o prueba | Entorno y snapshot | Resultado y código de salida | Evidencia saneada |
|---|---|---|---|
| (ninguna por este revisor) | checkout `fable`, SHA `1e92f61…` | no ejecutado: sin shell | — |
| `verify_corpus.py --dir docs/linea-base` | coordinador, macOS, Py 3.9.6 | "sin fallos, 0 avisos", 0 | brief |
| `unittest discover scripts/hooks/tests` | coordinador | 77 OK, 0 | brief |
| `unittest discover scripts/audit/tests` | coordinador | 20 OK, 0 | brief |
| `unittest discover scripts/ci/tests` | coordinador | 21 OK, 0 | brief |
| `gh run list --workflow outline-sync.yml --branch main --limit 4` | coordinador | 4 `failure` | brief |
| `check-map` reproducido | coordinador | 10 `.md` sin mapear | brief |
| `grep runs-on` | coordinador | 8 `ubuntu-latest` | brief; coincide con mi lectura (F-06) |

No ejecutado y motivo: H-01–H-08 sobre copia desechable (no es tarea del revisor; sin shell); `markdownlint` (no instalado, según el brief); metadata del modelo efectivo (no accesible al revisor).

## Cobertura y límites

| Área o escenario | Revisado | Resultado | Falta comprobar |
|---|---|---|---|
| `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md` | íntegros | F-09 | — |
| `.claude/rules/*` (6) | íntegros | F-02, F-09, F-11 | — |
| `.claude/agents/*` (5) | íntegros | F-08 (auditor-corpus), F-11 (revisor-pr); sin hallazgos en `redactor-docs`, `libox-audit-*` | — |
| `.claude/skills/*` (6) | íntegros | F-07 (outline-sync), F-12 (outline-skills); sin hallazgos en `libox-pr`, `libox-versionar-doc`, `libox-registrar-hallazgo` | — |
| `.claude/settings.json`, hookify (2) | íntegros | sin hallazgos; hookify cubre menos que `guard_bash` (p. ej. `HEAD:refs/heads/main`), pero es segunda línea declarada | eficacia real del patrón hookify |
| `scripts/hooks/*.py` y tests | íntegros | F-01, F-02, F-03, F-04, F-05, F-13 | ejecución de los comandos del brief |
| `scripts/ci/*.py`, tests | íntegros | sin hallazgos en `check_commit_messages.py`; F-03 (cobertura de `check_protected_paths.py`) | `git_objects.py` no leído |
| `scripts/audit/run.py`, `audit_reports.py`, tests | íntegros | sin hallazgos; H-05/H-07/H-08 documentales | `sanitize.py` no leído |
| `scripts/team_digest.py`, `team-digest.sh` | íntegros | F-05 | — |
| `scripts/outline-*` | íntegros | F-07 | existencia real de documentos Outline |
| `.github/workflows/*` (7), CODEOWNERS | íntegros | F-06, F-07, F-14; `protected-paths.yml` con `pull_request_target` sobre la base: diseño correcto, sin hallazgo | ruleset de GitHub |
| `verify_corpus.py` | líneas 1–90 | F-08 | resto del script |
| `docs/equipo/*` (7) | 5 íntegros; `onboarding.md` parcial (50–69); `estilo-documentacion.md` no leído | F-04, F-08, F-09, F-12 | los dos parciales |
| Decisiones citadas (`decisiones-2026-10-27/28.md`, plan rev7, `r0-backend-go-design.md`) | 28/10 íntegra; resto por `grep`/encabezado | base de F-09 | lectura íntegra de 27/10 y 04/10 |
| `scripts/contracts/`, `scripts/database/` | no leídos (fuera del alcance declarado) | — | — |
| Canon `docs/linea-base/`, `src/` | excluidos por alcance | — | — |

Incertidumbres globales: modelo efectivo de este revisor; todo lo relativo a Outline, paquetes rev6–rev9 y ruleset de GitHub; valor real de `CLAUDE_PROJECT_DIR` en worktrees; literal de los 3 bloqueos Write atribuidos a `.github/workflows/`. Este informe no ratifica el stack, no autoriza cambios en el corpus ni levanta ningún freeze; los claims legales que aparecen en las decisiones citadas conservan su marca `[LEGAL→ABOGADO]`.

Archivos de mayor peso para la síntesis (absolutos, en el checkout `fable`):
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/scripts/hooks/guard_bash.py`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/scripts/hooks/guard_edit.py`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/scripts/hooks/session_status.py`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/scripts/team_digest.py`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/.github/workflows/outline-sync.yml`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/scripts/outline-map.json`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/verify_corpus.py`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md`
- `/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/fable/docs/superpowers/plans/2026-10-28-emision-conjunta-rev7.md`
