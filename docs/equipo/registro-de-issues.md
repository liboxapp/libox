---
title: Registro de issues
status: vigente
tags: [equipo, issues, outline]
updated: 2026-12-26
description: Regla para registrar en Outline los fallos del software (BUG-), con su descripción, sus pruebas y cómo se arreglaron.
---

# Registro de issues

Instrucción de Diego del 2026-12-26: los fallos del software se registran en Outline, en el
[Registro de issues (BUG)](https://liboxapp.getoutline.com/doc/registro-de-issues-bug-HGFBSl2In1)
(id `a9877ec4-0161-4083-800c-b57089cd7863`), con un documento por fallo debajo del índice.

La instrucción autoriza a crear y actualizar los `BUG-` y su índice sin preguntar cada vez. No
autoriza a publicar en otros documentos. Los pasos están en el skill `/libox-registrar-issue`.

## Cuándo se registra

- **Al confirmar un fallo**, reproducido o visto en ejecución, y antes de corregirlo. Una sospecha
  se comprueba primero.
- **Al corregirlo**, en la misma sesión: cómo se arregló y su nuevo estado.
- Antes de crear uno, buscar en el índice si ya existe. Si existe, se completa.

No se registran los errores propios que se corrigen antes de hacer commit, lo que falta por
construir, ni los supuestos, cambios, riesgos e ideas, que van al doc 20 con
`/libox-registrar-hallazgo`.

## Nomenclatura

`BUG-` y un número correlativo de tres cifras: `BUG-001`. El título del documento es
`BUG-001 · qué falla`, dicho como lo vería quien usa el producto. El número no se reutiliza.

| Campo | Valores |
|---|---|
| Estado | Abierto, En curso, Resuelto, Descartado |
| Importancia | Crítica: pierde o expone datos o dinero. Alta: impide seguir. Media: confunde o hace perder trabajo. Baja: molesta, pero se puede seguir |

## Formato

Una tabla con Estado, Importancia, Dónde, Lo encontró y Fecha, y tres apartados:

1. **Descripción:** qué pasa, cómo se reproduce y qué debería pasar.
2. **Pruebas:** capturas o salidas. Si no hay, se dice.
3. **Cómo se arregló:** causa, cambio (commit o PR) y cómo se comprobó. Hasta entonces, «Pendiente»,
   con la causa si se conoce.

«Resuelto» exige haber repetido los pasos después del cambio, o una prueba que falle sin él. Si el
cambio aún no está integrado en `main`, el issue lo dice.

## Límites

- Mirar cada captura antes de subirla: nada de datos de personas reales, credenciales ni tokens.
- Un fallo de seguridad que siga abierto se le cuenta a Diego antes de publicar cómo se reproduce.
- Registrar un fallo no autoriza a corregirlo en las [zonas sin generación asistida](../../.claude/rules/zonas-sin-ia.md).
- Solo se aplica en sesiones de Claude: no detecta por sí sola lo que ocurra fuera de ellas.
