---
title: Parche que levanta el congelamiento de src/ — MVP1
status: borrador
tags: [harness, guards, parches, mvp1]
updated: 2026-12-26
description: Parche con prueba que quita la regla y el guard que congelan src/, qué deja sin tocar y por qué el CI rechazará el PR que lo aplique.
---

# Parche que levanta el congelamiento de `src/`

Lo preparó la sesión de MVP1 el 26/12/2026. **No está aplicado.** Toca rutas que E4 protege, así
que lo aplica Diego. `LIBOX_DESCONGELAR_SRC=1` levanta el guard en una sesión; esto lo quita para todos.

## Qué cambia

| Archivo | Cambio |
|---|---|
| `.claude/rules/src-congelado.md` | Se borra |
| `scripts/hooks/guard_edit.py` | Fuera E2: las tres constantes, la lista de rutas admitidas, el mensaje y la condición. E1, E3, E4 y E5 siguen igual |
| `scripts/hooks/tests/test_guard_edit.py` | Las pruebas de E2 dejan paso a una: `src/`, `backend/`, `e2e/` y la configuración se escriben sin variable |
| `scripts/hooks/tests/test_guard_hardening.py` | Las pruebas que usaban `src/` como ruta protegida usan ahora `scripts/hooks/` |
| `docs/equipo/sistema-operativo-ia.md`, `docs/flujos/flujo-end-to-end.md` y `docs/desarrollo/pruebas-pendientes-rev6.md` | Se quita el enlace a la regla borrada. Si no, falla el check `links` |

## Antes de aplicarlo: el CI lo va a rechazar

`protected-paths` rechaza todo PR que toque `src/` mientras la regla exista en la rama base, y
**rechaza también el PR que borra la regla**, aunque no toque nada más
(`scripts/ci/check_protected_paths.py`, líneas 27 a 31). Hay dos salidas, y las dos son de Diego:

1. Integrarlo él por encima del check. No se ha comprobado si el ruleset se lo permite.
2. Cambiar antes `check_protected_paths.py` y su prueba en otro PR.

Este parche no toca el CI.

## Cómo se aplica

Desde la raíz del repositorio, en una rama propia:

```bash
git apply docs/equipo/parches-mvp1-20261226/levantar-congelamiento.patch
```

```bash
python3 -m unittest discover -s scripts/hooks/tests
```

## Qué se comprobó

En una copia sin `.git`, fuera del repositorio, con el parche aplicado:

- Las pruebas de los guards (90), de las políticas del CI (23) y de auditoría (20) pasan.
- Sin la variable, el guard deja escribir `backend/x.go`. La misma llamada, con el guard de hoy, se deniega.
- En el repositorio, solo `git apply --check`, que no escribe.

## Qué queda por cambiar aparte

Siguen diciendo que `src/` está congelado: `CLAUDE.md`, `src/CLAUDE.md`, el manual del
[OS de IA](../sistema-operativo-ia.md) y `.claude/agents/revisor-pr.md`. `session_status.py` ya avisa
por sí solo cuando falta la regla. `src/CLAUDE.md` mantiene además que no se añaden dependencias antes
de D1, que es otra decisión.

## El otro parche: skill para registrar issues

`skill-registrar-issue.patch` crea `.claude/skills/libox-registrar-issue/SKILL.md`, los pasos de la
[regla del registro de issues](../registro-de-issues.md). No depende del anterior. También toca una ruta
que E4 protege, así que lo aplicó Diego el 26/12/2026 en la rama `feat/mvp1-organizador`:

```bash
git apply docs/equipo/parches-mvp1-20261226/skill-registrar-issue.patch
```

La regla funciona sin él. Se comprobó que lo instalado es idéntico al parche; el skill no se ha
ejecutado todavía.
