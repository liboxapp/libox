---
title: Parches que levantan el congelamiento de src/ — MVP1
status: borrador
tags: [harness, guards, parches, mvp1]
updated: 2026-12-26
description: Los dos parches que levantan el congelamiento de src/ (el del CI y el de la regla y el guard), en qué orden van y qué se comprobó.
---

# Parches que levantan el congelamiento de `src/`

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

## Antes de aplicarlo: el parche del CI

`protected-paths` rechaza todo PR que toque `src/` mientras la regla exista en la rama base, y
**rechaza también el PR que borra la regla**, aunque no toque nada más. Nadie puede integrar por encima:
el ruleset de `main` no admite excepciones, tampoco para un administrador (comprobado el 26/12/2026).

`quitar-congelamiento-del-ci.patch` quita esa parte del control. El canon emitido sigue protegido igual.
Relaja un control y adelanta D1, así que decidirlo es de Diego. El orden:

1. Un PR con `quitar-congelamiento-del-ci.patch`. El control de hoy lo deja pasar.
2. Rebasar sobre `main` el [PR 65](https://github.com/liboxapp/libox/pull/65) (MVP1).
3. Otro PR con `levantar-congelamiento.patch`, que quita la regla y el guard local.

Para el paso 1, desde la raíz del repositorio y en una rama propia sacada de `main`:

```bash
git apply docs/equipo/parches-mvp1-20261226/quitar-congelamiento-del-ci.patch
```

Se probó en una copia, con las ramas reales: el control de hoy admite el paso 1 y rechaza 27 archivos del PR 65;
con el parche, no rechaza ninguno, ni tampoco el paso 3. La prueba nueva falla sin el parche. Pasan las 16 del CI
y, con los tres pasos dados, las 90 de los guards.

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
