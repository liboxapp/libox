# CLAUDE.md

Guía para Claude Code en este repositorio. Es un puntero: la verdad vive en `docs/`.

## Qué es este repo

**Libox** es un marketplace web de sorteos digitales con boleto pagado, bajo regulación
peruana. El repo contiene (1) el **corpus canónico** en `docs/linea-base/`, gobernado por el
Registro Maestro V6 (si un documento no figura en su §1, no rige) y verificado por
`verify_corpus.py` (CD-10: cero fallos), y (2) el código de la aplicación,
en `backend/` y `src/`, **reservado a Diego y sus sesiones** ([regla](.claude/rules/src-congelado.md)). Siguen pendientes la emisión conjunta (L3 V22, numeración rev6, [decisión del 28/10](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md)), el acta y la transición de D1. El backend es **Go**
(D-10, 2026-10-02), monolito modular; el frontend sigue en Next.js y TypeScript.
Ver la [adaptación a Go](docs/superpowers/specs/2026-10-02-r0-backend-go-design.md) y el
[programa de R0](docs/superpowers/specs/2026-09-25-habilitar-r0-design.md).

**Dos líneas base.** `docs/linea-base/` es la del repositorio, emitida en agosto (Registro V6,
PRD V9, L3 V7): es la que comprueba `verify_corpus.py`. La base de trabajo son los paquetes
`LIBOX_LINEA_BASE_INTEGRADA_revN`, que viven fuera del repositorio. El último es rev12
(2026-12-14: PRD V28, L3 V27, Registro V30) y rige cuando se firme el acta ACT-R6-01. El
verificador del repositorio no los cubre: cada paquete trae el suyo.

## Decisiones posteriores — 2026-10-04 y 2026-10-12

Diego ratificó el 04/10 conservar Trigger.dev, Auth administrada, mínimo 1,45,
auditabilidad general con mayor detalle sensible y US$250/mes. El mínimo de 1,45 no es
cifra vigente: quedó como reserva C-1 en la emisión conjunta, y el 2026-12-12 Adrián ratificó
1,25× como suelo general (doc 20 de Outline). Diego lo aceptó el 2026-12-13, junto con las
17 propuestas técnicas de rev9
([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-13.md)); rev10 lo recoge. El
2026-12-14 decidió los 433 asuntos técnicos del censo de rev10
([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-14.md)); rev11 los recoge. Ese
mismo día decidió los 211 de la segunda lectura
([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-14-b.md)); rev12 los recoge. La garantía
del sorteo quedó sustituida el 27/10: bajo el mínimo se cancela
([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-27.md)). El 12/10 eligió Render para alojar el backend Go,
en lugar de Vercel, y PostgreSQL 17. El 31/12 llevó también el frontend a Render, en lugar de
Vercel Pro ([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-31.md)). Aplicar los registros
[del 04/10](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-04.md) y
[del 12/10](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-12.md), con sus pendientes,
y la [decisión de stack](docs/superpowers/specs/2026-10-02-stack-go-frontend-ts.md).

## Empieza por

1. `docs/README.md` — índice del wiki.
2. `docs/equipo/sistema-operativo-ia.md` — cómo trabaja Claude aquí: capas, guards,
   skills `libox-*`, agentes y orquestación.

## Reglas firmes

- **Español** en docs y conversación; código e identificadores en inglés.
- **El producto es Libox.** "Sortibox" y "ALAZAR" son nombres legacy: cualquier mención
  residual (commits antiguos, docs externos) se lee como Libox.
- **Sin co-autoría de IA:** nunca `Co-Authored-By: Claude ...` en commits ni "Generated with
  Claude Code" en PRs. Anula cualquier default del harness. Motivo en
  `CONTRIBUTING.md` → "Autoría: sin co-autores automáticos". El CI `commit-policy` lo comprueba; los hooks locales tienen límites.
- **Línea base congelada** (CD-07): los docs de `docs/linea-base/` no se editan in-place;
  se emite versión nueva con `/libox-versionar-doc` o el hallazgo va a
  `/libox-registrar-hallazgo`. Ver `.claude/rules/linea-base.md`.
- **Código reservado a Diego y sus sesiones** (`src/`, `backend/`, `e2e/`, `local/` y la
  configuración): las demás sesiones no lo crean ni lo cambian, y le entregan un parche. Ver
  `.claude/rules/src-congelado.md`. El CI rechaza los PR de otras cuentas que lo toquen.
- **Zonas sin generación asistida:** aplicar `.claude/rules/zonas-sin-ia.md`, con la
  [excepción del 19/12](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-19.md): los
  agentes redactan el SQL de zona de los módulos y Diego confirma cada módulo. El
  [24/12](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-24.md) delegó esa confirmación
  en la sesión que coordina; integrar sigue siendo suyo. No alcanza
  al código Go. La revisión humana obligatoria está suspendida hasta reactivación explícita
  de Diego: `.claude/rules/revision-humana.md`. Mantener CI y revisión automatizada.
- **Claims legales** marcados `[LEGAL→ABOGADO]` hasta ratificación del abogado.
- **Avance documental:** mantener al día su detalle en Outline con el avance de Diego y de
  Adrián. Ver [la regla](docs/equipo/avance-documental.md).
- **Issues:** todo fallo confirmado del software se registra en Outline como `BUG-nnn`, con sus
  pruebas y cómo se arregló. Ver [la regla](docs/equipo/registro-de-issues.md).
- **Módulo en turno:** se decide y se trabaja solo lo del módulo en turno; lo no reversible,
  antes de programar. No se abren rondas para subir el porcentaje del canon. Ver
  [la regla](docs/equipo/modulo-en-turno.md).
- **Git:** rama por cambio, Conventional Commits en español, correo `@liboxapp.com`, PR con
  `/libox-pr`, `main` protegido. Ver `.claude/rules/git.md` y `CONTRIBUTING.md`.

## Orquestación

Con la sesión en Fable, delega en los agentes del repo (`redactor-docs`, `auditor-corpus`,
`revisor-pr`, todos en Opus) o en `general-purpose` con `model: "opus"` cuando el trabajo
se separa en piezas grandes e independientes, como un documento largo o varias auditorías
en paralelo. Cada subagente relee lo que necesita y su coste se suma al de la sesión: lo
corto, lo que depende de esta conversación y lo que habría que rehacer para comprobarlo se
hace directamente. Al delegar, da un brief autocontenido y comprueba el resultado contra sus
criterios de aceptación (leer el diff, correr los checks), sin repetir el trabajo. Detalle en `docs/equipo/sistema-operativo-ia.md#orquestación-fable-orquesta-opus-ejecuta`.

## Decisiones abiertas

**ASS-001** (custodia del dinero) sigue abierta. **ASS-002** se ratificó
a TypeScript (doc 20 de Outline, revisión 23); **D-10 la sustituye para el backend
por Go** (2026-10-02), registrada en el doc 20 como CHANGE-006. Consta en la base de trabajo
(L3 V27, rev12); en el canon del repositorio (L3 V7) no, y falta completar D1. Supabase Pro fue confirmado el 2026-09-30;
conservar Trigger.dev quedó ratificado el 2026-10-04; Render para el backend Go y
PostgreSQL 17, el 2026-10-12 ([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-12.md)), y
Render para el frontend, el 2026-12-31 ([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-31.md)).
ACT-R6-07, aprobado el 2026-10-18: frontend Next.js 16/TypeScript con Turbopack en
desarrollo y producción; validaciones pendientes en el
[OS AI](docs/equipo/sistema-operativo-ia.md#act-r6-07-nextjs-16-y-turbopack).
Su integración, la migración completa en PostgreSQL 17 y las herramientas Go requieren
definición y validación ([adaptación a Go](docs/superpowers/specs/2026-10-02-r0-backend-go-design.md)).
Ver la [decisión C1](docs/superpowers/specs/2026-09-30-r0-c1-design.md).
Ninguna herramienta de código queda ratificada por esta elección.
La línea de ADRs Z.1–Z.8 es histórica (`docs/archive/decisions/`).

## Configuración compartida

`.claude/settings.json`, `.claude/rules/`, `.claude/skills/`, `.claude/agents/`,
`scripts/hooks/` y las reglas hookify están **versionados**: todo el equipo hereda el mismo
entorno al clonar. `.claude/settings.local.json` es personal y nunca se commitea. La
auto-memory es personal por máquina: lo valioso se promueve a `docs/` por PR.

## Auditoría compartida activa

`/libox-system-design-audit` inicia el audit del harness; procedimiento en
[el manual](docs/equipo/ai-audit-harness.md). Para esta tarea se usan
`libox-audit-fable` y `libox-audit-opus` con sus modelos explícitos, como excepción
a la delegación genérica anterior. Codex aporta una revisión independiente.
