---
title: Parches aplicados — PR 52
status: vigente
tags: [auditoria, run, harness, parches]
updated: 2026-12-13
description: Qué parches del run 20261212-harness quedaron integrados en main, cuáles no y qué falta para que actúen.
---

# Parches aplicados el 2026-12-13

Esta nota sustituye a la sección «Cómo aplicarlos» del `README.md` de esta carpeta, que es
inmutable y describe el estado del 12/12.

## Integrados en `main`

El PR #52 quedó integrado el 2026-12-13 (`main` en `2f0771e`), con un commit por parche:

| Parche | Commit en `main` |
|---|---|
| `01-estado-de-sesion.diff` | `c1bcce9` |
| `02-mensaje-e2.diff` | `10d597d` |
| `03-e4-resto-del-os.diff` | `aef7b9f` |
| `04-guard-bash-sin-fallo-abierto.diff` | `74b99cd` |
| `05-b5-integra-diego.diff` | `7cacf74` |
| `08-prueba-runners.diff` | `25bcb10` |
| `12-prueba-pins-documentados.diff` | `72ae38f` |
| `09-reglas-y-agentes.diff` | `4b6fd12` |
| `13-retirar-skill-del-espejo.diff` | `76a837e` |

Un décimo commit (`2f0771e`) pone al día `docs/equipo/sistema-operativo-ia.md`.

Sobre una exportación limpia de `main`: 95 pruebas de hooks, 23 de CI y 20 de auditoría, todas
en verde. Antes eran 77, 21 y 20.

## Sin aplicar

- `06-RELAJA-falsos-positivos.diff` y `10-RELAJA-outline-comentarios.diff`: relajan un control.
  Los decide y los aplica Diego.
- `07-check-outline-map.diff`: sin objeto desde que se retiró el espejo (PR #50).
- `11-politica-actions-protected-paths.json`: no es un parche del repositorio. La política ya
  existe en GitHub (31075).

## Cómo se aplicaron

Los aplicó el coordinador con `git apply`, por instrucción expresa de Diego. Diego había
declarado `LIBOX_EDITAR_OS=1` en `settings.local.json` y relanzado la app de escritorio, pero la
variable no llegó a los hooks (verificaciones 75 y 76 de `checks.md`). `git apply` era la vía que
el guard auditado no vigilaba; el parche 04 la cierra.

## Qué falta para que actúen

Los hooks corren desde el checkout principal, no desde `main`. Ese checkout está en una rama de
octubre con cambios sin guardar, así que no se actualiza con un `pull`. Basta traer a él los
scripts de los hooks (`scripts/hooks`, `scripts/team_digest.py` y `scripts/team-digest.sh`) desde
`origin/main`: en esas rutas no tiene cambios locales. Lo hace Diego desde su terminal.
