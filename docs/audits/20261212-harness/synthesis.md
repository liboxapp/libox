---
title: Síntesis provisional — run 20261212-harness
status: borrador
tags: [auditoria, run, harness]
updated: 2026-12-12
description: Conciliación de los informes de Fable y Opus sobre el harness; falta la revisión de Codex.
---

# Síntesis provisional del coordinador

**Provisional: falta Codex.** Diego lanza `codex-prompt.md`; con su informe se emite
`synthesis-attempt-2.md`. Esta síntesis no autoriza cambios en el corpus ni levanta ningún freeze.

## Identificación

- Run `20261212-harness`, objetivo `harness`, SHA `1e92f613644a2486e2af1826ccd7cbefb502125a`.
- Coordinador: sesión de Claude Code 2.1.296 por encargo de Diego. 2026-12-12, America/Lima.
- Informes: `fable-report.md` (14 hallazgos, F-01 a F-14) y `opus-report.md` (16, OPUS-01 a
  OPUS-16). Los dos dictaminan **requiere cambios**. `validate` tras guardarlos: código 0.
- Modelos solicitados: `claude-fable-5-1` y `claude-opus-5-5`. **Efectivos: no verificados.** La
  notificación de cada agente solo trae consumo: Fable 179.401 tokens y 74 usos de herramienta;
  Opus 168.662 y 69.
- Desviaciones declaradas por Opus: un `Glob` listó nombres de archivo de los checkouts `fable/` y
  `codex/` sin abrirlos; leyó la copia de control de `run.json`; y el plugin `context-mode`
  sustituyó la salida de dos `Grep`.
- Ningún revisor ejecutó comandos. H-01 a H-08 siguen sin ensayo en copia desechable.

## Correcciones del coordinador a su propio brief

| Dato del brief | Comprobado después | Cómo |
|---|---|---|
| I-01: 39 bloqueos de `guard_bash` | **20 llamadas bloqueadas.** Ninguna escribía en `src/` ni en `docs/linea-base/` | Recuento por identificador de llamada en el registro de la sesión; el primero contó mensajes repetidos |
| I-04: 9 bloqueos E4, parte en `.github/workflows/` | **3 llamadas**, todas en `.claude/rules/` (`src-congelado.md` y `avance-documental.md`). Ninguna en `.github/` | Mismo recuento. Los dos revisores señalaron la discrepancia y tenían razón: `guard_edit.py:58-61` no protege `.github/` |
| Resto de bloqueos | 1 de B1 y 1 de E2 sobre `Write` | Mismo recuento |

Consecuencia: el 27/11 el cambio de `hooks.yml` se entregó a Diego como orden sin que E4 lo exigiera.

## Conciliación

| Tema | Fable | Opus | Codex | Evidencia decisiva | Resolución y responsable |
|---|---|---|---|---|---|
| `guard_bash` bloquea lecturas | F-01 | OPUS-02 | pendiente | `guard_bash.py:129-131,143-146`; 20 de 20 bloqueos sin escritura protegida | Corregirlo relaja el guard: parche con prueba, decide Diego |
| `guard_bash` permite ante un error de parseo y no mira el cuerpo de un heredoc de intérprete | F-13 lo trata como riesgo aceptado | OPUS-02 propone cerrar | pendiente | `guard_bash.py:231-233`. Sin ejecutar | **Desacuerdo abierto.** La prueba de Opus (`test_unbalanced_quote_does_not_fail_open`) lo decide |
| Un script en archivo no se inspecciona | F-03: documentar y fijar con prueba | OPUS-03: leer el script y cubrir `git checkout/restore/apply` | pendiente | `guard_bash.py:143-146`; el manual lo admite (`sistema-operativo-ia.md:75-77`) | Documentar ya; el endurecimiento, parche para Diego |
| E4 no cubre workflows, `team_digest`, hookify ni `verify_corpus.py`, y CI no vigila el OS | F-03, F-04 | OPUS-01 | pendiente | `guard_edit.py:58-61`; `check_protected_paths.py:17-32` | Endurece: parche para Diego (toca `scripts/hooks/`) |
| E4 sin autorización a mitad de sesión | F-04 | OPUS-04 | pendiente | `guard_edit.py:97-99` | Documentar el procedimiento. Pasar a `ask` relaja: decide Diego |
| El resumen de inicio informa otra rama y un motivo caducado | F-05 | OPUS-05 | pendiente | `session_status.py:42-43` ignora el `cwd`; `refs/remotes/origin/HEAD` se abrevia a `origin` (comprobado con `git for-each-ref`) | No relaja: parche para Diego |
| Los hooks que corren son los del checkout principal | incertidumbre | OPUS, pregunta 5 | pendiente | `settings.json:8,13,25,35`. El principal está en `375e802` (13/10), 26 commits detrás de `origin/main`. Hoy `guard_bash`, `guard_edit`, `guard_paths` y `session_status` coinciden por SHA-1 con el worktree | Un arreglo integrado no actúa hasta actualizar ese checkout. Documentar; decide Diego |
| Motivo del freeze caducado en mensajes y reglas | F-02 | OPUS-06 | pendiente | `guard_edit.py:46`; `session_status.py:34`; `test_guard_edit.py:30` | No relaja: parche. `src-congelado.md` no se toca: CI lo deniega |
| Runners flotantes | F-06 | OPUS-07 | pendiente | 8 `runs-on: ubuntu-latest` | No relaja: lo aplica el coordinador por PR; la prueba va en `scripts/ci/tests` como parche |
| Espejo de Outline roto y comprobado solo tras el merge | F-07 | OPUS-08 | pendiente | `outline-sync.yml:3-11`; 10 `.md` sin mapear; 12 claves muertas | `concurrency` por PR. `check_outline_map.py` con pruebas, parche. Mapear o ignorar: decide Diego |
| El verificador acredita otra línea base y el PR puede cambiarlo | F-08 | OPUS-09 | pendiente | `verify_corpus.py:34-50`; `verify-corpus.yml:24` | Declarar el alcance en `CLAUDE.md` y manuales por PR. Traer rev9 al repositorio: decide Diego |
| Datos caducados en `CLAUDE.md`, `AGENTS.md` y `CONTRIBUTING.md` | F-09 | OPUS-10 | pendiente | Fable aporta pares dentro del repo: `CLAUDE.md:18` frente a `decisiones-2026-10-27.md:44` | Corrección documental por PR |
| Canon fuera del repositorio, editado en sitio, sin huellas | F-10 | OPUS-11 | pendiente | Hecho declarado; ningún guard sale del repo (`guard_paths.py:22-26`) | Registro versionado de huellas por paquete: propuesta para Diego |
| Zonas sin IA: la regla no alcanza a otros canales | F-11 | OPUS-12 | pendiente | `zonas-sin-ia.md:4` | Ampliar el texto de la regla: parche (E4) |
| La lectura autorizada de Outline no entrega comentarios completos | F-12 | OPUS-13 | pendiente | `outline-skills/SKILL.md:4,45`; `avance-documental.md:40` | Ampliar la allowlist relaja: decide Diego |
| Herramientas MCP sin guard; un plugin altera salidas | solo mención | OPUS-14 | pendiente | `settings.json:20-38` | **Un solo revisor.** Sin verificar. Queda para Codex |
| Agentes «solo lectura» con Bash; `gh pr merge` sin guard | — | OPUS-15 | pendiente | `auditor-corpus.md:4-5`; cero aprobaciones (`CONTRIBUTING.md:87-88`) | **Un solo revisor.** Endurece: parche para Diego |
| El saneador redacta evidencia no secreta | — | OPUS-16 | pendiente | `sanitize.py:11,15` | Menor. Relaja: decide Diego |
| Lógica de CI en YAML sin pruebas | F-14 | OPUS-08 | pendiente | `hooks.yml:54-69`; `outline-sync.yml:24-38` | Menor |

Coincidencias sin fuente común: los dos llegan por lectura del mismo código. Ninguna conclusión
está acreditada por ejecución; las pruebas propuestas son la evidencia que falta (H-06).

## Estado de H-01 a H-08

Todos documentales o pendientes. H-03 parcial: `markdownlint` consta como no ejecutado. Nada se
ensayó en copia desechable en este run.

## Cambios propuestos y quién los aplica

1. **Por PR del coordinador, sin relajar nada y en rutas que E4 permite:** fijar `ubuntu-24.04` en
   los ocho trabajos, `concurrency` en `outline-sync.yml`, y corregir `CLAUDE.md` y los manuales de
   `docs/equipo/` (alcance del verificador, alcance real de E4, vías de escritura abiertas, hooks
   del checkout principal).
2. **Parches con prueba para Diego, que no relajan** (tocan rutas de E4): estado de sesión y
   `team_digest`; mensaje de E2; `.github/` y hookify en `OS_PREFIXES`; `check_outline_map.py`;
   prueba de runners; guard para `gh pr merge`; inspección de heredocs de intérprete.
3. **Parches con prueba que relajan, para que Diego decida:** falsos positivos de `guard_bash`;
   `ask` en E4; lectura de comentarios en `outline-skills`; saneador.
4. **Decisiones de Diego:** mapear o ignorar los 10 documentos y las 12 claves; traer rev9 al
   repositorio o versionar sus huellas; actualizar el checkout principal.

## Condiciones de cierre

Informe de Codex guardado con `report`; `validate` en 0; síntesis definitiva; las pruebas de los
parches ejecutadas en rojo y en verde con su salida; y la decisión fechada de Diego sobre el punto 3.
