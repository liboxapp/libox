---
title: Antes de aplicar los parches — la integración de PR está bloqueada
status: borrador
tags: [auditoria, run, harness, ci]
updated: 2026-12-12
description: Desde el 02/12 GitHub bloquea pull_request_target en repositorios públicos y dos checks obligatorios no arrancan; qué se vio y qué salidas hay.
---

# Antes de aplicar los parches

Añade un paso previo a [README.md](README.md), que no puede editarse porque E5 protege los
informes ya guardados.

## Qué pasa

Desde el 02/12/2026 GitHub bloquea por defecto el disparador `pull_request_target` en
repositorios públicos. De él depende `.github/workflows/protected-paths.yml`, que produce dos de
los ocho checks que exige el ruleset de `main`: `protected-paths` y `commit-policy`. No llegan
a arrancar, así que **ningún PR puede integrarse en `main`**. El workflow no cambió desde el
29/09; cambió la plataforma.

Se vio en [liboxapp/libox#46](https://github.com/liboxapp/libox/pull/46): seis checks en verde,
ninguno fallando y la integración bloqueada. La evidencia está en las verificaciones 28 a 33 de
[checks.md](../checks.md).

## Salidas

1. **Permitir el disparador con una política de Actions** (ajustes del repositorio, Actions,
   Policies), acotada a `.github/workflows/protected-paths.yml`. Conserva el control tal como
   está: el workflow ya corre solo código de la base, con token de lectura y sin secretos, y
   trata el PR como datos. Si la política apunta a todos los workflows, su lista de eventos
   debe incluir también los que usan los demás, o dejarán de ejecutarse.
2. **Cambiar el workflow a `pull_request`.** Relaja el control: la definición del workflow
   pasaría a venir del propio PR, que podría neutralizar la comprobación que lo juzga.

La primera es un ajuste de seguridad del repositorio y la decide y aplica Diego. La segunda no
se ha preparado. Con cualquiera de las dos, los checks del PR #46 hay que relanzarlos.

Referencia: [Securely using pull_request_target](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target#default-policy-for-pull_request_target),
de la documentación de GitHub, leída el 2026-12-12.
