---
title: Parches del harness 07 y 08 — troceo de la orden y carpetas enteras
status: borrador
tags: [harness, guards, parches]
updated: 2026-12-18
description: Dos parches con prueba que endurecen los guards (leer la orden como el shell y proteger la carpeta entera de una ruta del OS); qué cierran, cómo se verificaron y cómo se aplican.
---

# Parches del harness 07 y 08 — 2026-12-18

Continúan [los cinco del mismo día](README.md). Salieron al revisar el guard de Bash con una
lectura independiente, mientras se preparaba otro cambio. Los dos endurecen; ninguno relaja un
control. Tocan rutas que E4 protege, así que **los aplica Diego desde su terminal**. La sesión
que los preparó no modificó ninguna ruta protegida ni ejecutó las órdenes de las tablas: se
pasaron al hook por la entrada estándar, sobre exportaciones de `main` fuera del repositorio.

La numeración salta el 06. Ese parche suspende B5 en parte, relaja un control y no se entrega
aquí: espera la decisión de Diego.

## Qué fallaba

Ocurre en `main` y también con los cinco parches aplicados.

| Orden | Hoy | Con el parche | Parche |
|---|---|---|---|
| `echo a#b; git push origin main` | pasa | B2 | 07 |
| `curl -s https://x.y/z#frag && git push origin main` | pasa | B2 | 07 |
| `echo a#b; git commit -m "docs: x"` con un trailer de IA | pasa | B1 | 07 |
| `echo a#b; gh pr merge 60 --rebase` | pasa | B5 | 07 |
| `git status # ver` y, en la línea siguiente, `cp x scripts/hooks/guard_bash.py` | pasa | E4 | 07 |
| `git push` con barra invertida al final y, en la línea siguiente, `origin main` | pasa | B2 | 07 |
| `gh pr` con barra invertida al final y, en la línea siguiente, `merge 60` | pasa | B5 | 07 |
| `rm -rf scripts/hooks`, `rm -rf .claude/rules` | pasa | E4 | 08 |
| `rm -rf scripts/*`, `rm -rf scripts/{hooks,ci}` | pasa | E4 | 08 |
| `git checkout HEAD~5 -- scripts/hooks` | pasa | E4 | 08 |
| `rm -rf` de la carpeta de hooks del checkout principal, por su ruta absoluta | pasa | E4 | 08 |

Para los del 07 no hace falta mala fe: basta una URL con fragmento, un `$#`, un comentario al
final de una línea o un commit en varias líneas. En el historial del proyecto hay siete órdenes
reales en las que el guard solo leía una parte; en una, 3 palabras de 44.

## Qué hace cada uno

| Parche | Qué cambia |
|---|---|
| `07a-troceo-sobre-main.diff` | `guard_bash.py`: función nueva `shell_view`, que prepara la orden antes de trocearla. Quita los comentarios como los quita el shell, deja como parte de la palabra el `#` que no está al principio de una y une la línea que acaba en barra invertida con la siguiente. Pruebas en `test_guard_troceo.py` |
| `07b-troceo-sobre-los-cinco-parches.diff` | El mismo cambio, para aplicarlo después de los parches 01 a 05, que tocan la misma función |
| `08-carpetas-protegidas.diff` | `guard_edit.py`: una ruta que nombra una carpeta del OS, una que la contiene, o un comodín o unas llaves que la alcanzan, se trata como lo de dentro. Cubre también la carpeta desde la que corren los hooks, por su ruta absoluta. Solo E4. Pruebas en `test_guard_carpetas.py` |

La causa del 07 es `shlex`: abre comentario en cualquier `#`, se lleva el salto de línea al
saltarse un comentario y toma por separador el que sigue a una barra invertida. La del 08 es
que E4 compara con prefijos acabados en barra (`scripts/hooks/`) y la carpeta misma no casaba.

## Verificación

Sobre exportaciones limpias de `8a33d81` (sin `.git`), con `git apply`. Las filas dan lo mismo
con Python 3.9.6, 3.12.13 y 3.13.13. Cada prueba nueva se vio fallar antes de escribir el cambio.

| Árbol | hooks | ci | audit |
|---|---|---|---|
| `main` | 95 OK | 23 OK | 20 OK |
| Con 07a | 111 OK | 23 OK | 20 OK |
| Con 08 | 109 OK | 23 OK | 20 OK |
| Con 07a y 08 | 125 OK | 23 OK | 20 OK |
| Con 01–05 | 131 OK | 23 OK | 20 OK |
| Con 01–05, 07b y 08 | 161 OK | 23 OK | 20 OK |

- **Contra el historial.** Las 9.844 órdenes Bash distintas de los transcripts del proyecto se
  pasaron por el guard actual y por el parcheado, sin ejecutarlas. Ninguna deja de denegarse.
  Con el 08 no cambia ninguna decisión; con el 07 se deniega una de más (ver abajo).
- **Sobre una copia de los hooks del checkout principal:** los parches se aplican y, al
  deshacerlos, los archivos quedan como estaban, byte a byte.
- **Lecturas independientes.** `libox-audit-opus` leyó el 07 dos veces y el 08 tres, sin conocer
  la conclusión. Encontró una regresión en la primera versión del 07 y destapó el fallo del
  comentario; en el 08, llaves sin normalizar, el dialecto de comodines de zsh y las reglas
  hookify nombradas con comodín. Todo está aplicado. Los últimos cambios del 08, que solo
  deniegan más, no tuvieron cuarta lectura.

## Cómo aplicarlos

Desde tu terminal, en una rama nueva sobre `main`:

```bash
P=docs/equipo/parches-harness-20261218
git apply $P/07a-troceo-sobre-main.diff
git apply $P/08-carpetas-protegidas.diff
python3 -B -m unittest discover -s scripts/hooks/tests
```

Son independientes entre sí. Si aplicas también los cinco primeros, el orden es 01 a 05,
después `07b` en lugar de `07a`, y `08`, que es el mismo archivo en los dos casos. Con `07a` ya
puesto, el parche 02 no se aplica: hay que deshacerlo antes con `git apply -R`.

Los hooks corren desde el checkout principal: hasta que ese checkout tenga los parches, los
guards siguen como estaban.

## Lo que decides tú

1. **Una orden del historial pasa a denegarse con el 07, y es un falso positivo.** Es un heredoc
   que escribe markdown fuera del repositorio; su cuerpo trae una comilla invertida seguida de
   `##`. Antes el guard cortaba la línea ahí; ahora la lee entera y toma un `>` del texto por
   una redirección. Es el defecto ya conocido de analizar el cuerpo de un heredoc como shell.
   Evitarlo es una línea; a cambio, un comentario dentro de comillas invertidas volvería a
   ocultar lo que sigue en la línea.
2. **La carpeta del canon queda fuera del 08.** `rm -rf docs/linea-base` sigue pasando. La
   regla que hace falta tiene que distinguir borrar de añadir: sin eso quedaría denegado copiar
   una versión nueva a esa carpeta. Pide tocar también `guard_bash.py`.

## Lo que no cubren

- **Las variables.** `rm -rf scripts/$X` pasa, como hoy.
- **Una línea con comillas sin cerrar** se sigue revisando solo con expresiones regulares, que
  buscan git, gh, redirecciones y `tee`.
- **Las órdenes que el guard nunca ha mirado:** `find -delete`, `rsync --delete`, `tar` o un
  script en un archivo.
- **Copiar dentro de una carpeta que contiene rutas protegidas.** Con el 08, `cp x scripts/` se
  trata como una orden sobre `scripts` entera. Hoy ya lo deniega el congelamiento; cuando se
  levante habrá que nombrar el destino completo. Lo mismo con un paréntesis en la ruta, que en
  zsh puede ser un comodín: `orden > >(tee registro.log)` se seguirá denegando.
- **El CI.** Las suites se pasaron en local; las correrá el PR que aplique los parches.
