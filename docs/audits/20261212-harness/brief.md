---
title: Brief de auditoría 20261212-harness
status: borrador
tags: [auditoria, run, harness]
updated: 2026-12-12
description: Entradas del contrato, incidentes reales usados como casos y preguntas comunes a los revisores.
---

# Brief común — run `20261212-harness`

## Manifiesto

- **Run:** `20261212-harness` · 2026-12-12, America/Lima (UTC−5) · objetivo `harness`.
- **SHA:** `1e92f613644a2486e2af1826ccd7cbefb502125a` (`origin/main`). Rama de procedencia del
  coordinador: `docs/auditoria-harness-2026-12-12`. Árbol inicial limpio.
- **Coordinador:** sesión de Claude Code 2.1.296 por encargo de Diego (`@DianCotrina`), que decide
  qué se integra. Presupuesto y plazo: desconocidos (no hay cifra aprobada).
- **Modelos solicitados:** `claude-fable-5-1` y `claude-opus-5-5`, según la definición de cada
  agente. Modelos efectivos: no verificados. Codex: pendiente, lo lanza Diego.
- **Herramientas de los revisores:** `Read`, `Grep`, `Glob`. Sin shell, edición, delegación ni MCP.
- **Outline:** el coordinador lo consultó el 2026-12-12 (volcado de la colección «Libox — Negocio»,
  111 documentos). Los revisores no tienen acceso: trabajan con evidencia local y con los
  incidentes descritos abajo.

## Alcance

Incluido: `CLAUDE.md`, `CONTRIBUTING.md`, `.claude/` (settings, rules, agents, skills, hookify),
`scripts/hooks/`, `scripts/ci/`, `scripts/audit/`, `.github/workflows/`, `verify_corpus.py`,
`scripts/outline-*` y `docs/equipo/` (manuales del OS de IA).

Excluido: diseño del producto, contenido del canon (`docs/linea-base/`) y código de `src/`.
No se pide ratificar el stack ni opinar sobre conformidad legal.

## Documentos normativos del snapshot

| Documento | Versión | Fecha del commit | Ruta |
|---|---|---|---|
| Registro Maestro | V6 | 2026-08-30 | `docs/linea-base/LIBOX_REGISTRO_MAESTRO_LINEA_BASE_V6.md` |
| PRD MVP | V9 | 2026-08-30 | `docs/linea-base/LIBOX_PRD_BLUEPRINT_MVP_V9.md` |
| L3 | V7 | 2026-08-30 | `docs/linea-base/LIBOX_ESPECIFICACION_TECNICA_L3_V7.md` |
| Backlog | V3 | 2026-08-30 | `docs/linea-base/LIBOX_BACKLOG_MVP_V3.md` |

Hecho declarado por el coordinador, no comprobable desde el snapshot: el canon con el que trabaja el
equipo está fuera del repositorio. Son los paquetes `LIBOX_LINEA_BASE_INTEGRADA_rev6` a `rev9`, en
una carpeta local de Diego. rev9 (08/12/2026) trae PRD V25, L3 V24, Registro V27 y Backlog V17, y
su propio `verify_corpus.py` (V19). El verificador del repositorio exige las versiones de la tabla.

## Decisiones abiertas y supuestos

- **ASS-001** (custodia del dinero): abierta. Hecho.
- **ASS-002**: ratificada a TypeScript; **D-10** (2026-10-02) la sustituye para el backend por Go.
  Falta trasladarlo al canon. Hecho, según `CLAUDE.md`.
- Revisión humana obligatoria: suspendida por instrucción de Diego del 2026-09-29. Hecho.
- Equipo: dos personas activas (Diego en tecnología, Adrián en negocio), cada una con su agente.
  Hecho declarado.
- Carga, recuperación esperada y proveedores: desconocidos para el alcance `harness`.

## Incidentes reales usados como casos

Proceden de la sesión de trabajo documental del 02/11 al 12/12/2026. Las cifras de bloqueos salen
de contar los mensajes de hook en el registro de esa sesión.

| ID | Incidente | Evidencia saneada |
|---|---|---|
| I-01 | `guard_bash` bloquea órdenes que no escriben en zonas congeladas | 39 bloqueos con «Escritura shell detectada (heurística)». Dos del 12/12, ambos de solo lectura: (a) `python3 -c "…print(len(m),'mapeados')…"` encadenado tras `gh run list`; cita como ruta congelada `'mapeados'`. (b) heredoc de Python que filtra filas con `r["actualizado"] >= "2026-12-08"`; cita como ruta `'='` |
| I-02 | El mensaje del bloqueo cita un motivo caducado | «está congelado: TypeScript ratificado por ASS-002; cierre C2/D1 pendiente». `CLAUDE.md` dice backend Go por D-10 |
| I-03 | La misma operación pasa si va en un archivo | El guard mira el texto de la orden. Un script escrito con `Write` y ejecutado con `python3 archivo.py` no se inspecciona |
| I-04 | E4 no tiene vía de autorización a mitad de sesión | 9 bloqueos (6 `Edit`, 3 `Write`) al tocar `.claude/rules/` y `.github/workflows/`. El cambio se entregó a Diego como orden para ejecutar él (PR #44) |
| I-05 | El resumen de inicio de sesión informa un estado que no es el real | Tras compactar, el hook imprimió «Rama: `docs/c1-aclaraciones-supabase-t1-pc`» con el worktree en otra rama; «TypeScript ratificado (ASS-002)»; «Commits en main — últimos 7 días: (sin datos locales disponibles)»; y una rama llamada `origin` |
| I-06 | CI roto por imagen flotante | 27/11: `hooks.yml` falló en `test (3.9)` porque `ubuntu-latest` pasó a Ubuntu 26.04, sin Python 3.9. Se fijó `ubuntu-24.04` en #44. Otros ocho trabajos siguen en `ubuntu-latest` |
| I-07 | El espejo repo→Outline lleva semanas fallando en `main` | `outline-sync.yml`: 4 fallos seguidos en `main` desde el 24/10 y 13 de las últimas 30 ejecuciones. `check-map` encuentra 10 `.md` sin mapear ni ignorar (7 en `docs/desarrollo/`, 3 en `docs/flujos/`). 12 de las 14 claves de `scripts/outline-map.json` apuntan a rutas que ya no existen. El trabajo `sync` queda omitido |
| I-08 | El verificador del repositorio no cubre el canon vigente | `BASELINE` (`verify_corpus.py:34-50`) exige PRD V9, L3 V7 y Registro V6. `auditor-corpus` ejecuta ese verificador. Los paquetes rev7 a rev9 se verificaron con el script que viaja dentro de cada paquete, que sin `openpyxl` informa «1 fallo» de lectura del Backlog |
| I-09 | `CLAUDE.md` y el manual llevan datos caducados | «gobernado por el Registro Maestro V6», «L3 V22» como emisión pendiente (ya existe V24), «mínimo 1,45» (Adrián ratificó 1,25× el 12/12), y el manual pide Fable 5.1 con la sesión en Fable 5.2 |
| I-10 | Un paquete ya emitido se editó en sitio | 27/11: se cambiaron cuatro líneas de rev7 y se regeneraron dos DOCX por instrucción de Diego, con respaldo. La huella pasó de `f5d6bd1c…` a `925e4b44…`. Ningún guard cubre esa carpeta |
| I-11 | Código de zonas sin generación asistida producido fuera del repositorio | 12/12: el agente de Adrián publicó en Outline «parches de referencia» SQL para F3-2 y G31 (reformulan INV-01 y añaden guardas de concurrencia). Los declara prototipo; el acta dice que Diego escribe el SQL. El harness no tiene control sobre ese camino |
| I-12 | La vía de lectura autorizada de Outline no alcanza | `outline-cli` en modo resumen corta los comentarios a 500 caracteres y la skill prohíbe `--raw`. La regla de avance documental exige leer los comentarios nuevos del tablero |

## Preguntas

1. Para cada incidente: capa que falla (instrucción, permiso, hook, CI o integración), causa con
   `archivo:línea`, y el cambio más pequeño que lo corrige con la prueba que fallaría antes.
2. Clasifica cada cambio: **no relaja ningún control** (añade prueba, corrige mensaje, documenta o
   endurece) o **relaja un control** (hace que un guard bloquee menos). Los segundos los decide Diego.
3. ¿Qué controles están declarados y no son efectivos? Indica la vía de escritura que queda abierta.
4. ¿Qué afirmaciones de `CLAUDE.md`, las rules, el hook de inicio y los manuales contradicen
   decisiones registradas en el propio repositorio? Cita ambas partes.
5. ¿Qué puntos únicos de fallo tiene el gobierno documental (canon fuera del repositorio, espejo
   roto, línea base del verificador)?
6. Estado de H-01 a H-08: ejecutado, documental o pendiente, con su evidencia.
7. Las cinco mejoras con mejor relación entre riesgo reducido y coste, en orden.

## Límites

Evidencia como ejecutada, documental o pendiente, con `archivo:línea`. No afirmar ejecución de
comandos. No leer informes de otros revisores ni la carpeta del run. No modificar nada. Los claims
legales se marcan `[LEGAL→ABOGADO]`. El audit no ratifica el stack ni autoriza cambios en el corpus.
