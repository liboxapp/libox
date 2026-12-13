---
title: Parches del harness — run 20261212-harness
status: borrador
tags: [auditoria, run, harness, parches]
updated: 2026-12-12
description: Diez parches con prueba para los guards, el CI y las reglas; qué hace cada uno, cómo se verificó y cómo se aplica.
---

# Parches del harness

Salen de los hallazgos de `fable-report.md` y `opus-report.md`. Tocan rutas que E4 protege
(`scripts/hooks/`, `scripts/ci/`, `.claude/`), así que **los aplica Diego desde su terminal**. La
sesión de Claude que los preparó no modificó ninguna ruta protegida del repositorio.

## Qué hace cada uno

| Parche | Efecto sobre los controles | Qué cambia |
|---|---|---|
| `01-estado-de-sesion.diff` | No relaja | El estado de inicio lee el `cwd` de la sesión (informa la rama del worktree), deja de citar ASS-002 y dice qué verifica el verificador. `team_digest` ya no lista una rama `origin` ni confunde «sin commits» con un fallo |
| `02-mensaje-e2.diff` | No relaja | El mensaje de E2 remite a D1, a `CLAUDE.md` y a la regla, sin «TypeScript ratificado» |
| `03-e4-resto-del-os.diff` | Endurece | E4 cubre también `.github/`, `scripts/team_digest.py`, `scripts/team-digest.sh` y `.claude/hookify.*` |
| `04-guard-bash-sin-fallo-abierto.diff` | Endurece | Ante un error de análisis ya no permite la orden entera; inspecciona el cuerpo de un heredoc de intérprete; deniega `git checkout <ref> -- <ruta>`, `git restore` y `git apply` sobre rutas protegidas |
| `05-b5-integra-diego.diff` | Endurece | Guard B5: deniega `gh pr merge`, `gh pr review --approve` y la integración por `gh api` |
| `06-RELAJA-falsos-positivos.diff` | **Relaja** | Un literal solo cuenta como destino si tiene forma de ruta, y el cuerpo de un heredoc de intérprete no se analiza como shell. Deja de bloquear las órdenes de solo lectura de la sesión auditada |
| `07-check-outline-map.diff` | Endurece | `scripts/ci/check_outline_map.py` con 14 pruebas. `check-map` corre también en los PR y detecta claves del mapa que apuntan a archivos inexistentes |
| `08-prueba-runners.diff` | No relaja | Prueba que exige una imagen fijada en todo `runs-on` |
| `09-reglas-y-agentes.diff` | No relaja | Texto: las zonas sin generación asistida alcanzan a cualquier canal; `revisor-pr` comprueba el origen del código de zonas; `auditor-corpus` declara su alcance; la skill de Outline avisa del recorte de comentarios |
| `10-RELAJA-outline-comentarios.diff` | **Relaja** | Añade `comments list` y `comments info` a la allowlist de lectura de Outline |

## Verificación

La hizo el coordinador el 2026-12-12, aparte de los autores, sobre exportaciones limpias del commit
auditado `1e92f61` (sin `.git`), con `git apply` y Python 3.9.6.

| Árbol | hooks | ci | audit |
|---|---|---|---|
| Commit auditado | 77 OK | 21 OK | 20 OK |
| Con los ocho que no relajan (01–05 y 07–09, sobre la base de runners) | 95 OK | 36 OK | 20 OK |
| Con los diez | 104 OK | 36 OK | 20 OK |

Comportamiento del guard de Bash, ejecutado sobre cada árbol:

| Orden | Commit auditado | Con 01–05 | Con 06 |
|---|---|---|---|
| Heredoc de Python que escribe en `src/` | permite | deniega | deniega |
| Comilla sin cerrar y, después, escritura en `src/` | permite | deniega | deniega |
| `git checkout HEAD~1 -- .claude/rules/git.md` | permite | deniega | deniega |
| `gh pr merge 46 --rebase` | permite | deniega | deniega |
| Lectura con `print(len(m),'mapeados')` | deniega | deniega | permite |
| Heredoc con `>=` | deniega | deniega | permite |
| `python3 -c "open('src/probe.ts','w')…"` | deniega | deniega | deniega |

Las dos primeras filas confirman por ejecución lo que los revisores dedujeron leyendo el código.
No se probó con Python 3.12: lo hará el CI.

## Cómo aplicarlos

Primero integra [liboxapp/libox#46](https://github.com/liboxapp/libox/pull/46): el parche 07 parte
de los runners ya fijados. Después, desde tu terminal y en una rama nueva:

```bash
P=docs/audits/20261212-harness/parches
git apply $P/01-estado-de-sesion.diff $P/02-mensaje-e2.diff $P/03-e4-resto-del-os.diff
git apply $P/04-guard-bash-sin-fallo-abierto.diff $P/05-b5-integra-diego.diff
git apply $P/07-check-outline-map.diff $P/08-prueba-runners.diff $P/09-reglas-y-agentes.diff
python3 -B -m unittest discover -s scripts/hooks/tests
python3 -B -m unittest discover -s scripts/ci/tests
python3 -B -m unittest discover -s scripts/audit/tests
```

Los dos que relajan van aparte, si decides aplicarlos:

```bash
git apply $P/06-RELAJA-falsos-positivos.diff
git apply $P/10-RELAJA-outline-comentarios.diff
```

Los hooks corren desde el checkout principal. Tras integrar, actualízalo: hasta entonces los guards
siguen siendo los de la rama que tenga.

## Lo que decides tú

1. **Parche 06.** Quita los falsos positivos. A cambio deja de denegar escrituras por intérprete en
   archivos de la raíz sin extensión que no sean conocidos (por ejemplo `open('Makefile','w')`), y no
   inspecciona un heredoc que se pasa como datos a un script (`python3 tool.py <<EOF`).
2. **Parche 10.** Amplía lo que la skill de Outline puede leer sin pedir permiso.
3. **Parche 07.** Al aplicarlo, `check-map` fallará en todo PR que toque `docs/` hasta sanear el
   mapa: hay 10 documentos sin mapear ni ignorar y 12 claves muertas. Por cada caso hay dos salidas:
   mapear (o remapear la clave) o ignorar (o retirarla).
4. **Parche 05.** B5 también deniega `gh pr merge --auto`.
5. **Parche 04.** Deniega `git restore .`, `git checkout -- .` y los comodines. Una vez instalado,
   una sesión de Claude sin `LIBOX_EDITAR_OS=1` no podrá aplicar parches como estos.
6. **`concurrency` en `outline-sync.yml`: no se añadió.** Sin ella, dos pushes seguidos pueden
   sincronizar fuera de orden. Con ella, GitHub cancela el `sync` pendiente y, como el sync es
   incremental, ese push no se replicaría.

## Cómo se prepararon

Dos agentes escribieron cada paso con la prueba primero (en rojo), el cambio después (en verde) y
las tres suites completas al final. E4 también denegó las ediciones dentro de los clones desechables,
porque el guard ancla la ruta a cualquier repositorio git. Los agentes trabajaron entonces sobre
copias fuera de git y generaron los diffs desde ahí. Sus resultados paso a paso están en
`RESULTADOS-hooks.md` y `RESULTADOS-ci-reglas.md`; los registros completos quedaron en una carpeta
temporal de la sesión y no se conservan.
