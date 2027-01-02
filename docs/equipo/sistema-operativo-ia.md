---
title: Sistema operativo de IA — cómo trabaja Claude Code en Libox
status: vigente
tags: [equipo, claude-code, hooks, skills, agentes, memoria]
updated: 2027-01-01
description: Manual humano de la capa operativa de IA del repo — qué carga Claude, qué hace cumplir el harness, qué skills y agentes existen, cómo se orquesta y cómo se extiende.
---

# Sistema operativo de IA

Capa operativa de Claude Code del equipo Libox. Está **versionada en este repo** y se
aplica sola al clonar: cualquier integrante (y su Claude) trabaja con las mismas reglas,
guards, skills y agentes. Diseño completo en el
[spec](../superpowers/specs/2026-08-30-sistema-operativo-ia-design.md).

## Las cinco capas

| Capa | Dónde vive | Qué hace |
|---|---|---|
| Contexto | [`CLAUDE.md`](../../CLAUDE.md) (raíz) · `.claude/rules/*.md` | Lo que toda sesión sabe. Las rules con `paths:` se inyectan solo al tocar su zona: `linea-base.md` (canon), `docs.md`, `src-congelado.md` (código reservado a Diego), `git.md`. |
| Enforcement | `.claude/settings.json` → `scripts/hooks/*.py` | Guards locales heurísticos; CI obligatorio es la barrera común. Tests en `scripts/hooks/tests/`, CI en `hooks.yml`. Hookify se conserva como segunda línea. |
| Capacidades | `.claude/skills/libox-*` · `.claude/agents/*.md` | Procedimientos invocables y subagentes especializados. |
| Manual | `docs/equipo/` | Este documento, el [estilo](estilo-documentacion.md) y el [onboarding](onboarding.md). |
| Memoria | `docs/` · rules · auto-memory personal | Ver "Memoria: qué va dónde". |

## Cómo trabaja una sesión

1. Al arrancar, dos hooks imprimen el digest de actividad del equipo y el estado del OS
   (rama, reserva del código, `verify_corpus`). El estado usa el `cwd` de la sesión: en un
   worktree informa su rama y su verificador, no los del checkout principal.
   `verify_corpus` cubre `docs/linea-base`, no los paquetes `revN` que viven fuera del repo.
2. Lee [`docs/README.md`](../README.md); identifica la zona que vas a tocar. La rule de
   esa zona se carga sola cuando abres un archivo de ella.
3. Si existe un skill para la tarea, úsalo: `/libox-versionar-doc`, `/libox-registrar-hallazgo`,
   `/libox-registrar-issue`, `/libox-pr`. El espejo automático hacia Outline se retiró el 2026-12-13.
4. Si el trabajo se separa en piezas grandes e independientes, delégalas (siguiente sección)
   y comprueba el resultado contra los criterios del brief.
5. Integra con `libox-pr`. `main` solo recibe PRs con rebase-and-merge. Desde el 2026-12-27 el agente
   integra los suyos con pruebas, salvo los que esperan a Diego
   ([diseño](../superpowers/specs/2026-12-27-flujo-agente-integra-design.md)).

## Orquestación: Fable orquesta, Opus ejecuta

Cuando el modelo de la sesión es Fable, delega las piezas de trabajo grandes y separables
(un documento largo, varias auditorías o revisiones independientes en paralelo y, cuando
exista código, features o suites de tests con interfaces claras) en subagentes con
`model: opus`, y sintetiza. Cada subagente arranca en frío, relee lo que necesita y suma su
coste al de la sesión: delegar compensa cuando la pieza es grande y su resultado vuelve
compacto. Lo corto, lo que depende del contexto de esta conversación y lo que habría que
rehacer para comprobarlo se trabaja directo.

- **Brief autocontenido:** objetivo, archivos en alcance, reglas aplicables (o la rule que
  las contiene), criterios de aceptación y qué debe devolver.
- **No se delega** lo trivial, el análisis que depende de esta conversación ni las
  operaciones de git/PR.
- **Gate de revisión:** nunca se releva un "listo" sin comprobarlo contra los criterios de
  aceptación del brief — leer el diff, correr los checks —; comprobar no es rehacer el trabajo.
  Si un worker falla dos veces con el mismo brief, el orquestador toma el control.
- Reconocimiento amplio del repo: agente `Explore` con `model: sonnet`.
- En sesiones con Opus o inferior, se trabaja directo.

Agentes disponibles: `redactor-docs` (escribe docs no canónicos y borradores de V(n+1)),
`auditor-corpus` (solo lectura; hallazgos clasificados), `revisor-pr` (solo lectura;
veredicto aprobar/cambios).

## Guards activos y válvulas de escape

| Guard | Bloquea | Válvula |
|---|---|---|
| B1 | `git commit` con trailer de co-autoría de IA | Ninguna: regla firme. |
| B2 | `git push` a `main` | Ninguna: abre PR. |
| B3 | commit que toca `docs/linea-base/` o `verify_corpus.py` con fallos (CD-10) | Corregir hasta cero fallos. |
| B4 | commit con correo fuera de `@liboxapp.com` | `git config user.email <tu>@liboxapp.com`. |
| B5 | `gh pr merge`, `gh stack merge`, `gh pr review --approve`, crear un alias de `gh`, la integración, la entrada en una cola o la aprobación de un PR por `gh api` (y el de GraphQL o de revisiones cuyo contenido no se vea) y borrar o renombrar la etiqueta `espera-a-diego` | `LIBOX_AGENTE_INTEGRA=1`, que solo fija Diego en su equipo: deja pasar `gh pr merge <n> --rebase --match-head-commit <sha>` si el PR es de su cuenta, no toca rutas reservadas (`.sql`, línea base, las de E4, `.agents/`, `.codex/`, `CLAUDE.md`, `AGENTS.md`), nunca llevó la etiqueta y tiene los checks obligatorios en verde, con `app` entre ellos. Si no puede comprobarlo, deniega. El automerge de la aplicación de escritorio, que no pasa por el guard, está denegado en `.claude/settings.json`. |
| E1 | editar in-place un archivo `_V<n>` existente del canon | `LIBOX_PERMITIR_INPLACE=1` (solo con acuerdo explícito). |
| E2 | escribir fuera del allowlist de documentación/infraestructura: el código está [reservado a Diego y sus sesiones](../../.claude/rules/src-congelado.md); incluye `src/**`, `backend/**` y la configuración; `src/**/CLAUDE.md` exento | `LIBOX_DESCONGELAR_SRC=1`, que solo fija Diego en su equipo; no exime CI. |
| E3 | escribir Sortibox/ALAZAR en contenido nuevo fuera de los archivos que enuncian la regla (`CLAUDE.md`, `CONTRIBUTING.md`, `.claude/rules\|agents\|skills`, `docs/equipo`, `docs/superpowers`) y de `docs/archive/` | `LIBOX_PERMITIR_LEGACY=1` (solo con acuerdo explícito). |
| E4 | modificar `scripts/hooks/`, `scripts/ci/`, `scripts/audit/`, `.claude/rules`, `.claude/agents`, `.claude/skills`, `.github/`, `scripts/team_digest.py`, `scripts/team-digest.sh`, las reglas hookify o los settings. No cubre `verify_corpus.py` ni `CLAUDE.md` | `LIBOX_EDITAR_OS=1`, con autorización y aviso en stderr. |
| E5 | sobrescribir un informe existente bajo `docs/audits/<run-id>/` | Ninguna; crear otro intento. Excluye manifest, checks y codex-prompt. |

Las variables se ponen en el entorno al lanzar Claude Code o en `"env"` de
`.claude/settings.local.json` (personal, gitignorado). Un fallo interno de un guard nunca
bloquea: ante error, permite con **AVISO** visible, sin volcar el payload.
No hay autorización a mitad de sesión: la variable se lee al lanzar Claude Code. Si una
sesión necesita tocar una ruta de E4, o se relanza con la variable o entrega el cambio a
Diego como parche con su prueba. En la app de escritorio, la variable declarada en `"env"`
de `.claude/settings.local.json` de un worktree no llegó a los hooks tras relanzar la app
(comprobado el 2026-12-13): ahí solo queda el parche.

Se comprueban rutas léxicas y reales, worktrees y mayúsculas. La inspección de Bash
no ejecuta el comando: reconoce formas Git y escrituras obvias; no es un parser
completo ni un sandbox. Inspecciona el cuerpo de un heredoc de intérprete y deniega
`git checkout <ref> -- <ruta>`, `git restore` y `git apply` sobre rutas protegidas. Si la
orden no se puede analizar, la revisa línea a línea en lugar de permitirla entera.
Un script opaco puede eludir la heurística. Codex no ejecuta
estos hooks automáticamente; aplica las mismas reglas y los checks de CI.
Los timeouts de hooks son 15 s (edición/digest), 35 s (estado) y 45 s (Bash);
Bash reserva 35 s para sus comprobaciones y limita la verificación del corpus a 20 s.

### Límites conocidos

Los encontró el audit del harness del 2026-12-12 (run `20261212-harness`). Nueve
correcciones con prueba entraron el 2026-12-13; estos límites siguen abiertos.

- **Los hooks corren desde el checkout principal**, con el código de la rama que tenga. Un
  arreglo integrado en `main` no actúa hasta actualizar ese checkout.
- **`guard_bash` bloquea de más.** En la sesión auditada bloqueó 20 órdenes y ninguna escribía
  en una zona protegida. Toma por ruta cualquier literal entre comillas de una orden de
  intérprete que contenga `open(` o `write`, y analiza el cuerpo de un heredoc como shell.
  Corregirlo relaja el guard: hay un parche con prueba que espera la decisión de Diego.
- **Y sigue sin ver** un script guardado en un archivo (`python3 archivo.py`), un parche que
  llega por la entrada estándar (`git apply` sin archivo, `git am`) ni los alias de git.
  Las herramientas MCP no pasan por ningún guard, tampoco `ctx_execute` cuando ejecuta shell.
- **B5 reconoce texto, no intenciones.** En los casos directos ve `gh` envuelto en `(…)`, `$(…)`,
  `bash -c`, `eval` o un heredoc, y lee el archivo de una consulta GraphQL. No ve:
  - un script guardado, otro lenguaje (`python3 -c`) ni `curl` con el token;
  - `gh`, la acción, la ruta u opciones puestos en variables, listas o llaves (`{merge,12}`);
  - código que llega a otro shell por `trap`, `alias`, `watch`, `env -S`, `su`, `ssh`, `source`,
    `echo '…' | bash` o `bash -c "$(…)"`;
  - una consulta partida en trozos, metida en un heredoc con `$(cat …)` ni un archivo que cambia en la
    misma orden;
  - la etiqueta cambiada por `gh api`, ni una escritura directa en `main` por la API. Esta segunda la
    impide el ruleset, que exige PR.
- **Fuera del repositorio no hay guards.** Los paquetes `LIBOX_LINEA_BASE_INTEGRADA_revN`
  viven en una carpeta local y E1 no los protege.
- **CI vigila las rutas de E4 solo en los PR de otras cuentas.** En los de Diego, para hooks,
  reglas, agentes y workflows la única barrera es local.

Por eso la barrera común es el CI y la decisión de integrar, que es de Diego.

## Memoria: qué va dónde

| Capa | Guarda | Autoridad |
|---|---|---|
| `docs/` (repo) | Hechos, decisiones y procedimientos del proyecto | Canónica |
| `.claude/rules/` | Reglas operativas por zona | Canónica |
| Auto-memory personal (`~/.claude/projects/<repo>/memory/`) | Preferencias de trabajo de cada persona | Personal; nunca hechos del proyecto |
| claude-mem, agentes GSD | — | Retirados ([ADR Z.8](../archive/decisions/Z8-roles-memoria-contexto.md)); desactivados a nivel proyecto |

Si algo valioso aparece en la memoria personal, se promueve a `docs/` por PR.

## Cómo extender el OS

- **Regla nueva:** archivo en `.claude/rules/` con `paths:` si es por zona; una regla, un lugar.
- **Guard nuevo:** función pura en `scripts/hooks/`, test rojo primero en `scripts/hooks/tests/`,
  wiring en `.claude/settings.json`; `hooks.yml` debe quedar verde.
- **Skill nuevo:** `.claude/skills/libox-<verbo>/SKILL.md`, menos de 80 líneas, apunta al canon.
- **Agente nuevo:** `.claude/agents/<rol>.md` con `model: opus`, herramientas mínimas y
  `disallowedTools` si solo lee.
- Todo entra por PR con CI y revisión automatizada. La revisión humana sigue
  suspendida hasta que Diego la reactive explícitamente.

## Capa `dev` pendiente (C2/D1)

El backend es Go (D-10) y el frontend TypeScript con
[ACT-R6-07](#act-r6-07-nextjs-16-y-turbopack). Tras la emisión conjunta (L3 V22, [decisión del 28/10](../superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md)) y el acta, el PR de D1 actualiza
`src/CLAUDE.md` y añade agentes `ejecutor-feature`, `tester` y `depurador` más una rule de
desarrollo para `src/`. Desde el 2026-12-27 el código no está congelado, sino
[reservado a Diego y sus sesiones](../../.claude/rules/src-congelado.md).

## ACT-R6-07: Next.js 16 y Turbopack

Diego aprobó el 2026-10-18 **Next.js 16 + TypeScript para frontend y Turbopack
como compilador en desarrollo y producción**. Go continúa en API y worker.
La decisión consta en el [benchmark ACT-R6-07](https://liboxapp.getoutline.com/doc/act-r6-07-benchmark-nextjs-14-vs-16-KYfjxwCbDf)
y en [pendientes y decisiones técnicas Rev6](https://liboxapp.getoutline.com/doc/diego-pendientes-y-decisiones-tecnicas-rev6-dET6AASY9e).

- **Estado instalado al 18/10:** [`package.json`](../../package.json) y
  [`package-lock.json`](../../package-lock.json) fijan Next.js **16.3.0**. Registrar
  esta decisión no actualiza dependencias.
- **Candidato evaluado:** el benchmark probó **16.4.2**. Al ejecutar la actualización,
  verificar y fijar el parche estable mantenido de Next.js 16; el benchmark no
  acredita por sí solo la compatibilidad integral de Libox.
- **Pendiente de ejecución:** revisar compatibilidad de dependencias y configuración,
  actualizar y verificar el lockfile, ejecutar lint, build y tests, validar el
  despliegue e incorporar la decisión en L3 mediante su proceso de emisión.
- **Licencia y hosting:** Turbopack usa licencia MIT, sin coste de licencia ni
  obligación de alojarse en Vercel. Render aloja la API y el worker Go según las
  [decisiones del 12/10](../superpowers/specs/c1-l3-v8/decisiones-2026-10-12.md), y
  también el frontend desde las
  [del 31/12](../superpowers/specs/c1-l3-v8/decisiones-2026-12-31.md).

Es una decisión aprobada documentada en el OS AI; no emite el canon, completa D1
ni abre el [código reservado a Diego](../../.claude/rules/src-congelado.md).
Todo agente que retome implementación debe conservar estas restricciones.

## ACT-R6-10: flujo y pruebas pendientes

Diego aprobó el 2026-10-18 el criterio de importes de órdenes y doble firma T-14,
y pidió conservarlo como trabajo pendiente de pruebas unitarias. Consultar el
[registro de pruebas Rev6](../desarrollo/pruebas-pendientes-rev6.md) antes de retomar
H22-06/H22-07: contiene el flujo aprobado y los IDs de pruebas unitarias e integración.
Implementación y pruebas siguen **PENDIENTES**; los unitarios no acreditan el control
en BD. Diego es el responsable humano de las zonas protegidas; ejecutor y fecha,
por confirmar. El registro no abre el código reservado ni emite el canon.

## ACT-P08: flujo actual y recorridos

El [flujo end-to-end rev6](../flujos/flujo-end-to-end.md) sustituye el diagrama del
19/06/2026 e incorpora los ocho criterios aprobados y las confirmaciones de Diego.
Tiene seis recorridos y casos E2E-P08-01 a E2E-P08-06 en el
[registro de pruebas](../desarrollo/pruebas-pendientes-rev6.md#act-p08-pruebas-del-flujo-completo).
Es una guía documental con pendientes explícitos; no acredita implementación,
no emite el canon ni abre el código reservado. Usarlo antes de retomar Desarrollo.
El [delivery aprobado](../flujos/delivery-premios-rev6.md), ACT-R6-14, conserva
recorrido, modalidades, evidencia, transición de servicios/registrables y segunda
firma registrable; diseño visual, implementación y pruebas siguen pendientes.

## ACT-R6-13/15/16: definición y ejecución futura

Por solicitud de Diego del 2026-10-18, consultar el [plan por regla](../desarrollo/plan-correcciones-rev6.md),
[contrato diario y privacidad](../desarrollo/controles-servicio-rev6.md) y
[alcance de entrega/manifiesto](../desarrollo/alcance-entrega-tecnica-rev6.md).
R6-15 tiene operación y privacidad aprobadas; ejecutores, cobertura, configuración
efectiva y pruebas se concretan antes de operar y durante desarrollo.
No generar código de zonas protegidas ni interpretar este plan como emisión o apertura del código reservado.

## Auditoría compartida

El [harness activo](ai-audit-harness.md) incorpora la skill
`libox-system-design-audit` y los agentes `libox-audit-fable` / `libox-audit-opus`.
Su selección explícita de modelos prevalece sobre la convención genérica de agentes
en esta tarea. Codex comparte el procedimiento mediante `AGENTS.md`.
