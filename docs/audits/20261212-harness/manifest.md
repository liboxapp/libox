---
title: Manifiesto de auditoría 20261212-harness
status: borrador
tags: [auditoria, run]
updated: 2026-12-12
description: Snapshot verificable; completar brief separado antes de lanzar revisores.
---

# Snapshot

- SHA: `1e92f613644a2486e2af1826ccd7cbefb502125a`
- Alcance: `harness`
- Rama: `docs/auditoria-harness-2026-12-12`
- Árbol inicial: limpio; modelos efectivos: no verificados.
- Fecha UTC: `2026-12-12T23:48:42.825711+00:00`.
- Coordinador: pendiente de registrar; presupuesto y plazo: desconocidos.
- Revisores: Fable claude-fable-5-1, Opus claude-opus-5-5, Codex según sesión.
- Cambio del 2026-12-13, por decisión de Diego: Codex no revisa este run. Ocupa su lugar un
  tercer revisor que ejecuta, agente de Claude con Opus solicitado, sobre copias sin `.git`.
- Herramientas Claude: Read, Grep, Glob; MCP, shell y edición prohibidos.
- Outline no consultado. Solo evidencia local; no acredita aprobación del diseño.

Antes de delegar, crear `brief.md` nuevo con versiones normativas, alcance incluido
/excluido, preguntas, responsables, decisiones abiertas, hipótesis y límites según
el contrato. Este manifiesto automático no sustituye esas entradas. Compartir el
mismo brief y checks saneados, nunca los informes de primera pasada. Las rutas de
cada checkout y su SHA quedan en `run.json`. No son un sandbox de filesystem.
