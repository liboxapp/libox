---
title: MVP1 — leer el sorteo de la base
status: borrador
tags: [mvp1, sorteos, backend, frontend, diseño]
updated: 2026-12-27
description: Las tres rutas que leen un sorteo, los de un organizador y una valoración, y cómo cambian las pantallas para no depender de la pestaña.
---

# MVP1: leer el sorteo de la base

Las pantallas del sorteo guardaban en la pestaña lo que la aplicación no podía leer
([diseño anterior](2026-12-27-mvp1-pantallas-sorteo-design.md)). Diego decidió el 2026-12-27 abrir tres
[lecturas con funciones](../../equipo/mvp1-consultas-lectura.md). Con ellas, el sorteo sale siempre de la
base: se cierra la pestaña y se sigue donde estaba.

## Rutas

| Ruta | Función de la base | Devuelve |
|---|---|---|
| `GET /raffles/{id}/management` | `read_raffle_management` | El sorteo, sus cuentas, el premio, las bases y el mínimo |
| `GET /clients/{id}/raffles?cursor=&limit=` | `read_client_raffles` | `raffles` y `next_cursor`, nulo si la página no se llena |
| `GET /valuations/{id}` | `read_prize_valuation` | La valoración y sus precios |

- **Lo ajeno y lo que no existe dan 404.** En la lista, cero filas: la base no distingue los dos casos.
- **Un subrol que no lee eso da 403.**
- **El servicio no calcula ni filtra.** Pasa quién actúa, y la base decide qué ve.
- **El cursor es el último sorteo de la página.** Uno mal formado, o que no es de ese organizador, da 400.
- `raffle_trace_id` es la traza del sorteo, con la que se envían sus pasos. `trace_id` sigue siendo la de
  la petición, como en las demás rutas.
- El filtro por estado de la función no se expone: ninguna pantalla lo usa todavía.

## Pantallas

- **Página del sorteo.** El servidor lee el sorteo y, si tiene, la valoración. A quien no puede leer la
  valoración (Cumplimiento) la base no le dice cuál es, y la página sale sin ella.
- **Ficha del organizador.** Lista sus sorteos, de veinte en veinte.
- **Tras cada paso se vuelve a leer la página,** también si el paso se rechaza. Sustituye a guardar lo
  enviado en la pestaña: si se pierde la respuesta, la página enseña lo que tiene la base. Un paso solo
  consta como hecho si es el mismo que se envió: las mismas bases, el mismo valor aprobado, el mismo precio.
- **Los precios del organizador se distinguen,** y no cuentan para ofrecer la aprobación. Si los de Libox
  son de comercios distintos y recientes lo decide la base.
- **Guardar las bases y enviar a revisión comprueban antes que siguen siendo las de la página,** para no pisar
  ni enviar lo que se cambió en otra pestaña. Lo que se está escribiendo se compara con las bases de las que
  partió, aunque la página se haya vuelto a leer. Las operaciones no las comparan: entre la comprobación y el
  envío queda un instante sin cubrir.
- **Lo escrito y no guardado no se pierde ni se envía.** El envío a revisión lo advierte.
- **La declaración jurada que falta se puede aceptar en cualquier momento.** La página no la da por hecha.
- **Publicar envía las bases y el mínimo que se vieron en la página,** no los que haya en ese momento. Así
  nadie publica un texto que no ha leído.
- **A quién le toca.** La base no dice quién es el titular. Si quien mira no es personal y puede leer el
  sorteo, es el titular, el único miembro que hay hoy. Al personal la página le dice «le toca al titular», sin
  el botón para actuar como él.
- **Quien compra no puede leer el sorteo,** porque no es del organizador: en su página recibe un 404. La
  compra sigue en la pestaña. Al abrir el sorteo, o su página de compra, el titular o el personal, la
  pestaña guarda solo lo que quien compra puede ver: título, premio, precio, fin de la venta, código y bases,
  y de qué organizador es, para no ofrecérselo a sus miembros. Si el sorteo deja de vender, la compra se
  sigue viendo.

## Límites

- **Una petición que llega tarde.** Si la web se queda sin respuesta y la base todavía no tiene el paso, pide
  reenviarlo igual. Si se mandan otras bases y las primeras llegan después, quedan las primeras. La página
  enseña siempre las que tiene la base, y Legal y Moderación las leen antes de seguir.
- **Una declaración jurada sin versión en vigor** sale como pendiente, igual que una sin aceptar: la base no
  dice cuál de las dos es. Aceptarla se rechaza, y publicar explica el motivo.
- **Un premio que no se puede aprobar.** Cumplimiento no lee la valoración, y la página le puede decir que
  falta la declaración jurada cuando el titular ya ve que hay que crear otro sorteo.
- **Una lista de veinte sorteos justos** ofrece una página más, que sale vacía.

## Descartado

- **Que el servicio lea el sorteo en nombre de otra persona para enseñárselo a quien compra.** Saltaría el
  permiso de la base. Lo resuelve el detalle público (consulta 8).
- **Dar por hecho un «cambió de estado».** Ya no hace falta: se lee.

## Cómo se comprueba

Go prueba cada ruta con el servicio simulado y cada lectura contra la base real: el titular, otro titular,
el personal, un subrol sin permiso, la paginación y que el mínimo leído es el que acepta publicar.
Playwright recorre el sorteo abriendo una pestaña nueva a mitad de camino y perdiendo respuestas.
