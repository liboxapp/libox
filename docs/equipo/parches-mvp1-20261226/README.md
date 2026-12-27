---
title: Parches del congelamiento de src/ y de la reserva del código — MVP1
status: vigente
tags: [harness, guards, parches, mvp1]
updated: 2026-12-27
description: Qué parches tocan el control del código de la aplicación, cuáles están aplicados, cómo se aplica el pendiente y qué se comprobó.
---

# Parches del control del código

Los preparó la sesión de MVP1. Tocan rutas que E4 protege, así que los aplica Diego.

| Parche | Qué hace | Estado |
|---|---|---|
| `quitar-congelamiento-del-ci.patch` | `protected-paths` deja de rechazar los cambios en `src/` | Aplicado: [PR 66](https://github.com/liboxapp/libox/pull/66), 26/12/2026 |
| `codigo-reservado-a-diego.patch` | El código solo entra en PR de Diego, y la regla lo dice | Se aplica en la rama `docs/src-solo-diego`, con esta nota |
| `skill-registrar-issue.patch` | Crea el skill para registrar issues | Aplicado: [PR 65](https://github.com/liboxapp/libox/pull/65) |

Hubo otro, `levantar-congelamiento.patch`, que quitaba la regla y el guard para todos. Se retiró el
27/12/2026 sin aplicarlo: Diego no quiere que los agentes de Adrián toquen este código, y el guard
es lo que los frena en su equipo.

## Qué cambia `codigo-reservado-a-diego.patch`

- **El CI.** `protected-paths` mira quién abre el PR. Si no es `DianCotrina`, solo admite cambios en
  los documentos de `docs/`, `README.md`, `CHANGELOG.md` y `.release-please-manifest.json` (los dos
  últimos los escribe el PR automático de versiones). Dentro de `docs/` no admite `linea-base/`, SQL,
  configuración, enlaces ni archivos `CLAUDE.md` o `AGENTS.md`.
- **El workflow** solo corre en los PR a `main`. Contra otra rama decidiría el guion de esa rama, y
  las antiguas no tienen este control.
- **El aviso.** Si la rama está atrasada, el check lo dice, para que nadie «arregle» archivos ajenos.
- **La regla** `.claude/rules/src-congelado.md` pasa de «congelado hasta D1» a «reservado a Diego y
  sus sesiones». Conserva el nombre del archivo porque otros documentos lo enlazan.
- **El guard local** deniega lo mismo que antes. Cambian su mensaje y la línea del inicio de sesión.
- **Los textos** que decían que `src/` está congelado: `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`,
  `src/CLAUDE.md`, el [OS de IA](../sistema-operativo-ia.md) y las guías del equipo.

La emisión conjunta, el acta y D1 siguen pendientes, y las zonas sin generación asistida, igual.

## Cómo se aplica

Desde la raíz del repositorio, en una rama propia:

```bash
git apply docs/equipo/parches-mvp1-20261226/codigo-reservado-a-diego.patch
```

```bash
python3 -m unittest discover -s scripts/ci/tests
```

```bash
python3 -m unittest discover -s scripts/hooks/tests
```

El control se ejecuta desde la rama base, así que actúa a partir del PR siguiente.

## Qué se comprobó

En una copia, sobre el `main` del 27/12/2026:

- Las pruebas nuevas fallan sin el cambio. Con él pasan las 24 del CI y las 95 de los guards.
- Se alteró el control de 17 maneras, una a una, y las pruebas lo notan siempre.
- Con las ramas reales, MVP1 (PR 65) pasa si lo abre Diego. Desde otra cuenta se rechazan 66 de
  sus archivos. El PR automático de versiones pasa.
- Este mismo cambio pasa el control de hoy y el nuevo.

## Límites

- El check distingue cuentas, no personas: si Adrián trabajara con la cuenta de Diego, no lo vería.
- El guard local solo actúa en Claude Code. Codex no lo ejecuta, y cualquiera puede activar
  `LIBOX_DESCONGELAR_SRC` en su equipo. La barrera común es el CI.
- Un PR ajeno que añada un workflow podría publicar otro check llamado `protected-paths`. GitHub
  pide aprobar los workflows de un fork solo a quien contribuye por primera vez. Se cierra en los
  ajustes de Actions, exigiéndolo a todos los externos. Es decisión de Diego. Mientras tanto, si un
  PR ajeno toca `.github/`, hay que mirar el diff.
- No se probó en GitHub con un PR de otra cuenta, porque no hay ninguna con la que hacerlo.

## El parche del skill para registrar issues

`skill-registrar-issue.patch` crea `.claude/skills/libox-registrar-issue/SKILL.md`, los pasos de la
[regla del registro de issues](../registro-de-issues.md). No depende de los otros. También toca una ruta
que E4 protege, así que lo aplicó Diego el 26/12/2026 en la rama `feat/mvp1-organizador`:

```bash
git apply docs/equipo/parches-mvp1-20261226/skill-registrar-issue.patch
```

La regla funciona sin él. Se comprobó que lo instalado es idéntico al parche; el skill no se ha
ejecutado todavía.
