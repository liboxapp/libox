---
title: Parches del harness — 2026-12-18
status: borrador
tags: [harness, guards, parches]
updated: 2026-12-18
description: Cinco parches con prueba que endurecen los guards (administración de GitHub, trabajo sin commit, orden tras prefijo y verificador del corpus); qué hace cada uno, cómo se verificó y cómo se aplica.
---

# Parches del harness — 2026-12-18

Salen de contrastar el harness con el artículo de buenas prácticas de Claude Code del
16/12. Todos endurecen; ninguno relaja un control. Tocan rutas que E4 protege, así que
**los aplica Diego desde su terminal**. La sesión que los preparó no modificó ninguna ruta
protegida: trabajó sobre una copia sin git fuera del repositorio.

## Qué hace cada uno

| Parche | Qué cambia |
|---|---|
| `01-b6-administra-diego.diff` | Guard nuevo **B6**: deniega las escrituras de administración del repositorio con `gh` (rulesets, protección de ramas, secretos, variables, activar o desactivar workflows, permisos y políticas de Actions, visibilidad, archivado, transferencia y borrado), por subcomando, por `gh api` o por GraphQL. Las lecturas pasan. B5 y B6 reconocen `-R o/r` antes del subcomando |
| `02-orden-tras-prefijo.diff` | El guard busca la orden detrás de asignaciones y envoltorios (`VAR=1 cp …`, `env`, `sudo`, `timeout`, `nohup`), abre subshells sin comillas (`( … )`, `$( … )`) e inspecciona el texto de `sh -c '…'` y `eval`. Hasta ahora `bash -c 'gh pr merge 60'` saltaba B5 y `FOO=1 cp x scripts/hooks/guard_bash.py` saltaba E4 |
| `03-b7-trabajo-sin-commit.diff` | Guard nuevo **B7**: deniega `git reset --hard` y los cambios de rama forzados si el árbol al que va la orden tiene archivos rastreados con cambios, o si no se puede saber. Deniega siempre `git clean` sin `-n`, `stash clear`, `stash drop` y `stash pop` sin entrada, `worktree remove --force`, restaurar o borrar el árbol entero y `rm -r` del directorio de la sesión |
| `04-e4-verificador-del-corpus.diff` | E4 cubre `verify_corpus.py`. `git rm`, `git mv`, `ln` y `perl -pi` cuentan como escritura sobre rutas protegidas |
| `05-manual-del-os.diff` | [sistema-operativo-ia.md](../sistema-operativo-ia.md): filas de B6 y B7, alcance de E4 y límites nuevos |

Los cinco se aplican en ese orden: cada uno parte del anterior.

Hay dos parches más del mismo día, el 07 y el 08, en
[troceo-y-carpetas.md](troceo-y-carpetas.md): el guard lee la orden como el shell y protege la
carpeta entera de una ruta del OS.

## Verificación

Sobre una exportación limpia de `872478a` (sin `.git`), con `git apply` y Python 3.9.6.
Cada prueba nueva se vio fallar antes de escribir el cambio.

| Árbol | hooks | ci | audit |
|---|---|---|---|
| `872478a` | 95 OK | 23 OK | 20 OK |
| Con 01 | 103 OK | 23 OK | 20 OK |
| Con 01–02 | 114 OK | 23 OK | 20 OK |
| Con 01–03 | 130 OK | 23 OK | 20 OK |
| Con 01–04 | 131 OK | 23 OK | 20 OK |

Órdenes pasadas al hook real por la entrada estándar, sin ejecutarlas. El contexto git es el
de cada directorio: el worktree de la sesión estaba limpio y el checkout principal no.

| Orden | Antes | Después |
|---|---|---|
| `gh api -X DELETE repos/liboxapp/libox/rulesets/17348180` | pasa | B6 |
| `gh workflow disable hooks.yml`, `gh secret set X`, `gh repo edit --visibility …` | pasa | B6 |
| `gh api repos/liboxapp/libox/rulesets/17348180` (lectura), `gh pr view 60` | pasa | pasa |
| `git reset --hard HEAD~3` en el checkout principal (con cambios) | pasa | B7 |
| `git reset --hard origin/main` en un worktree limpio | pasa | pasa |
| `git clean -fdx`, `git stash clear` | pasa | B7 |
| `git clean -n`, `git stash drop 'stash@{1}'` | pasa | pasa |
| `git restore .` desde un worktree | pasa | B7 |
| `git restore .` desde el checkout principal | bloquea | B7 |
| `FOO=1 cp x scripts/hooks/guard_bash.py` | pasa | bloquea |
| `bash -c 'gh pr merge 60 --rebase'` | pasa | B5 |
| `bash -c 'git push origin main'` | pasa | B2 |
| `cp /tmp/x verify_corpus.py`, y editarlo con Edit | pasa | E4 |
| `python3 verify_corpus.py --dir docs/linea-base` | pasa | pasa |

### Contra el historial

Las 11 310 órdenes Bash distintas de los transcripts del proyecto (junio a diciembre) se
pasaron por el guard actual y por el parcheado, sin ejecutarlas. El guard actual deniega 730.
El parcheado deniega 15 más y no deja de denegar ninguna:

- **4 de B6.** Son escrituras de administración que una sesión hizo a petición tuya: ajustar
  los métodos de merge, transferir el repositorio, los permisos de Actions de la organización
  y la política de Actions del 13/12.
- **2 de B7.** La misma orden, registrada dos veces: `git reset -q --hard HEAD` con el árbol
  sucio. Con el árbol limpio pasaría.
- **2 de E4.** Un `git rm` de `.github/workflows/outline-sync.yml`: E4 ya protegía esa ruta,
  pero `git rm` no pasaba por él.
- **7 falsos positivos.** `PYTHONPATH=… python3 -c "…"` con literales que el guard toma por
  rutas. Es el defecto ya conocido de la heurística de intérpretes; el prefijo lo ocultaba.

## Cómo aplicarlos

Desde tu terminal, en una rama nueva sobre `main`:

```bash
P=docs/equipo/parches-harness-20261218
git apply $P/01-b6-administra-diego.diff
git apply $P/02-orden-tras-prefijo.diff
git apply $P/03-b7-trabajo-sin-commit.diff
git apply $P/04-e4-verificador-del-corpus.diff
git apply $P/05-manual-del-os.diff
python3 -B -m unittest discover -s scripts/hooks/tests
```

Los hooks corren desde el checkout principal, que hoy está en otra rama y 61 commits detrás
de `origin/main`. Hasta que ese checkout tenga los parches, los guards siguen como estaban.

## Lo que decides tú

1. **B6 no tiene válvula.** Lo que antes pedías a una sesión (crear una política de Actions,
   cambiar los métodos de merge) lo ejecutarás tú. Es el mismo trato que B5.
2. **E4 sobre `verify_corpus.py`.** La skill `libox-versionar-doc` actualiza la tabla del
   verificador en cada emisión. Con el parche 04, ese cambio te llega como parche o la sesión
   se lanza con `LIBOX_EDITAR_OS=1`.
3. **Los 7 falsos positivos nuevos del parche 02.** Desaparecen con el parche 06 del audit del
   12/12, que relaja la heurística de intérpretes y sigue pendiente de tu decisión. Ver
   [los parches del 12/12](../../audits/20261212-harness/parches/README.md).
4. **`git stash pop` sin entrada queda denegado.** El stash es común a todos los worktrees. Si
   prefieres permitirlo, es un cambio de una línea en el parche 03.

## Lo que no cubren

- **CI sigue ejecutando el `verify_corpus.py` del PR.** Propuse que corriera la copia de la
  base y no sirve: la tabla de documentos vigentes está dentro del script y cambia en cada
  emisión, así que la copia de la base rechazaría toda emisión legítima. Cerrarlo pide separar
  la tabla de la lógica o una autorización explícita en el PR; las dos son decisión tuya.
- **Reglas de denegación en `.claude/settings.json`.** No van: no pude probarlas sin editar
  ese archivo y relanzar la sesión.
- **Lo que el guard no abre:** scripts en archivo, comillas invertidas, `"$(…)"` entre
  comillas, `… | sh`, `curl` contra la API de GitHub y las escrituras de shell tras `do`,
  `then` o `{`. Quitar esas palabras reservadas añadía 10 falsos positivos en bucles y
  bloques con la ruta en una variable, que el guard no puede resolver.
- **Python 3.12.** Solo se probó con 3.9.6; lo hará el CI.
- **`git branch -D`** y `rm` sobre archivos sin rastrear quedan fuera de B7.

## Cómo se prepararon

Cada paso con la prueba primero, en rojo, y las tres suites completas al final. Un revisor
independiente (`libox-audit-opus`) leyó la primera versión y encontró doce puntos. Los más
serios: B7 leía el estado del árbol de la sesión y no el del `cd` previo; B6 tomaba el valor
de un campo por endpoint, de modo que comentar un PR que nombrara `scripts/hooks/` quedaba
bloqueado; y varias formas de la misma orden seguían pasando. Se corrigieron con prueba, salvo
los límites de arriba. La versión corregida no ha pasado por una segunda revisión.
