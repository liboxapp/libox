---
title: Resuelto — la integración de PR vuelve a funcionar
status: borrador
tags: [auditoria, run, harness, ci]
updated: 2026-12-13
description: El 13/12 se creó la política de Actions que permite pull_request_target solo para protected-paths; sustituye a la nota «ANTES» de esta carpeta.
---

# Resuelto: la integración de PR vuelve a funcionar

Sustituye a [00-ANTES-desbloquear-integracion.md](00-ANTES-desbloquear-integracion.md), que se
conserva como estaba porque E5 protege los informes ya guardados. Ya no hay paso previo: se
puede seguir [README.md](README.md) tal cual.

## Qué se hizo

Diego eligió permitir el disparador con una política de Actions y pidió a Claude crearla. El
2026-12-13 se creó en `liboxapp/libox` la política 31075, «Permitir pull_request_target en
protected-paths», con el cuerpo de
[11-politica-actions-protected-paths.json](11-politica-actions-protected-paths.json):

- Activa.
- Limitada a `.github/workflows/protected-paths.yml`.
- Con `pull_request_target` como único evento permitido.

No se tocó ningún workflow ni el ruleset.

## Cómo se comprobó

- El workflow volvió a arrancar: ejecución 49071068859, con `protected-paths` y
  `commit-policy` en verde.
- [liboxapp/libox#46](https://github.com/liboxapp/libox/pull/46) tiene los ocho checks
  obligatorios en verde sobre `12dd6e3` y `mergeStateStatus: CLEAN`.
- La evidencia está en las verificaciones 36 a 39 de [checks.md](../checks.md).

## Lo que conviene saber

- La política vive en los ajustes de GitHub (Settings, Actions, Policies), no en el árbol. El
  PR #46 la describe en `docs/equipo/dependencias-harness.md`.
- Si se borra o se desactiva, vuelve el bloqueo sin ningún fallo visible: seis checks en verde
  y el PR bloqueado. Se consulta con `gh api repos/liboxapp/libox/actions/policies`.
- Es segura mientras ese workflow no ejecute contenido del PR. Hoy solo lee objetos git, con
  token de lectura y sin secretos.
- El parche 08, que vigila los runners, no cubre esto. Una comprobación de que los ocho
  contextos obligatorios informan en cada PR queda sin escribir.
