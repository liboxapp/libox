Instrucciones compartidas de Libox.

Lee `CLAUDE.md` y las reglas aplicables en `.claude/rules/` antes de trabajar.
El corpus y el scaffold conservan sus restricciones de cambio.
Para auditorías usa `.claude/skills/libox-system-design-audit/SKILL.md` en modo
revisor Codex y `docs/equipo/ai-audit-harness.md`. No simules revisiones de Claude.

## Módulo en turno

Se decide y se trabaja solo lo del módulo en turno; lo no reversible, antes de
programar. No abras rondas para subir el porcentaje del canon. Lee
[la regla](docs/equipo/modulo-en-turno.md) antes de proponer trabajo documental.

## Stack y controles para Codex

Backend **Go** y frontend **TypeScript/Next.js**, por decisión final de Diego
el 2026-10-02; monolito modular y PostgreSQL. Ver
[decisión de stack](docs/superpowers/specs/2026-10-02-stack-go-frontend-ts.md)
y [adaptación D-10](docs/superpowers/specs/2026-10-02-r0-backend-go-design.md).
La elección anterior de backend TypeScript queda sustituida. Diego ratificó
conservar Trigger.dev y Auth administrada el 2026-10-04. El 2026-10-12 eligió
Render para el backend, en lugar de Vercel, y PostgreSQL 17; ver
[decisiones del 04/10](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-04.md) y
[del 12/10](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-12.md).
El 2026-12-31 llevó también el frontend a Render, en lugar de Vercel Pro
([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-31.md)).
ACT-R6-07, aprobado por Diego el 2026-10-18: frontend Next.js 16/TypeScript con
Turbopack en desarrollo y producción. Versión instalada, política de parche y
validaciones pendientes en el
[OS AI](docs/equipo/sistema-operativo-ia.md#act-r6-07-nextjs-16-y-turbopack).
Adaptación L3/Go y validación del despliegue pendientes; la frontera de workflows se fijó
[el 28/10](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md).
El inventario/excepción Auth/KMS y la integración de identidad/autorización
siguen en diseño. El mínimo económico de 1,45 no es cifra vigente: quedó como reserva C-1
en la emisión conjunta, y el 2026-12-12 Adrián ratificó 1,25× como suelo general (doc 20 de
Outline); Diego lo aceptó el 2026-12-13
([registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-12-13.md)). Garantía del sorteo sustituida el 27/10
(bajo el mínimo se cancela; [registro](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-27.md)).
Toda operación debe ser auditable, con mayor detalle en las sensibles.
Supabase Pro + Trigger.dev confirmados en C1; la
migración completa en PostgreSQL 17 sigue por validar. Emisión conjunta
(L3 V22, numeración rev6; [decisión del 28/10](docs/superpowers/specs/c1-l3-v8/decisiones-2026-10-28.md))
y D1 pendientes. El código de la aplicación está reservado a Diego y sus sesiones: no lo
cambies salvo que él te lo pida en la conversación ([regla](.claude/rules/src-congelado.md)).
Detalle: [decisión C1](docs/superpowers/specs/2026-09-30-r0-c1-design.md).
Lee el [programa de R0](docs/superpowers/specs/2026-09-25-habilitar-r0-design.md).

Los hooks de `.claude/settings.json` no se ejecutan automáticamente en Codex.
No asumas que sus guards bloquean tus herramientas: aplica las mismas reglas
antes de escribir. Los checks obligatorios de CI son la barrera de integración
común; no son un sandbox local. La revisión humana obligatoria está suspendida
por instrucción explícita de Diego; ver la regla de revisión enlazada abajo.

## Zonas sin generación asistida

Backlog MVP V3 §1.3: implementación humana con propiedad fija para estas cinco
zonas. La segunda revisión está suspendida por la instrucción posterior de Diego:

- Motor de sorteo, serialización canónica y verificación.
- Asientos contables y transacciones canónicas.
- Concurrencia: reserva de inventario, bloqueo de saldo y ejecución única.
- Comprobaciones de incompatibilidad de subrol en ejecución.
- Cálculo de comisión e impuesto incluido.

Incluye las restricciones de rango de recaudación, régimen económico y campaña
con cupo atómico. Aplica por comportamiento, aunque cambien la ruta o el lenguaje.
No generes ni modifiques su código; delimita la tarea y remítela al dueño humano.
El detalle compartido está en [.claude/rules/zonas-sin-ia.md](.claude/rules/zonas-sin-ia.md).
Diego es el responsable actual. La [regla de revisión humana](.claude/rules/revision-humana.md)
suspende toda revisión humana obligatoria hasta que él la reactive explícitamente,
incluso si se incorporan Arom o Martin. No bloquear R0 por falta de segundo
revisor. Mantener CI, pruebas y revisión automatizada; la prohibición de generar
el código de estas zonas sigue vigente.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
