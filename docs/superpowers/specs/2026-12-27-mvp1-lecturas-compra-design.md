---
title: MVP1 — leer la compra de la base
status: borrador
tags: [mvp1, compras, boletos, backend, frontend, diseño]
updated: 2026-12-29
description: Cuatro lecturas para seguir una compra sin depender de la pestaña, ver los boletos, saber qué documentos faltan y abrir un sorteo sin ser de su organizador.
---

# MVP1: leer la compra de la base

El sorteo ya se lee de la base ([diseño anterior](2026-12-27-mvp1-lecturas-sorteo-design.md)). La compra
todavía se recuerda en la pestaña: si se cierra, se pierde, y quien compra solo puede abrir un sorteo que
esa pestaña ya conocía. Diego aprobó el 2026-12-27 pedir las cuatro
[consultas](../../equipo/mvp1-consultas-lectura.md) que lo resuelven: la 5, la 6, la 7 y el detalle de la 8.

Las funciones las escribe la sesión de la base, que las dio por verificadas el 2026-12-27. El código sigue
ese contrato. **Falta la confirmación de Diego.**

## Rutas

| Ruta | Qué devuelve | Quién |
|---|---|---|
| `GET /raffles/{id}` | El sorteo publicado, con sus bases y el mínimo en boletos | Cualquiera, sin sesión |
| `GET /me/orders/{id}` | Las compras propias en ese sorteo, con su último pago | Quien compra |
| `GET /me/tickets` | Los boletos propios, por sorteo | Su dueño |
| `GET /legal/gate?action=…&raffle_id=…` | Los documentos que faltan para comprar, publicar o verificarse | Cada uno, lo suyo |

- Los nombres salen de V22. La lista de compras no existe allí: `/me/orders/{id}` imita a `/me/tickets`.
- **El servicio no calcula ni filtra,** igual que en las lecturas del sorteo.
- **Lo ajeno y lo que no existe dan 404,** o una lista vacía.

## Pantallas

- **Página de compra.** Lee el sorteo por el detalle público y la compra por la suya. Ya no hace falta haber
  abierto el sorteo antes en esa pestaña.
- **La compra que se retoma es la última que se puede pagar:** la reserva en vigor, con cobro abierto o sin él. Si no hay
  ninguna, se enseña la última pagada o se empieza otra. De la que venció o se cerró se dice qué pasó.
- **Una compra a la vez.** La base admite dos reservas de la misma persona. La página no hace la segunda si ya
  hay una viva; si aun así hay dos, dice que son compras distintas. Cada respuesta se enseña con su compra.
- **Pagar vuelve a leer la compra.** El importe es el de la base, y un cobro abierto se sigue en vez de abrir
  otro. Si la respuesta se pierde, la página lee qué pasó y lo dice.
- **No se ofrece un pago que no daría boletos:** con el sorteo cancelado o suspendido, o con la reserva vencida.
  Desde el 31/12/2026, vencida tampoco se sigue un cobro ya abierto. Decide la base; la página lo mira antes.
- **Antes de reservar se dice** cuántos boletos hay y cuántos se vendieron, los plazos para reclamar y entregar,
  qué pasa si nadie reclama y quién paga el envío. Su coste no se informa, y así se dice (PRD, RN-18).
- **Dinero sin boletos.** Se dice siempre, también al volver otro día: «no pagues otra vez». No se ofrece otra
  compra, pero sí seguir una reserva que ya estuviera hecha.
- **Mis boletos.** Pantalla nueva: por sorteo, los números y el estado de cada uno. Un boleto anulado sale como
  anulado. Al terminar de pagar se enseñan los números.
- **Documentos.** La página de compra y la declaración jurada piden la versión que diga la base,
  y solo se acepta la que se enseñó. Si uno no tiene versión en vigor, lo dice y no pide aceptarlo. El texto sigue sin existir: se acepta un documento de ensayo `[LEGAL→ABOGADO]`.

## Qué queda en la pestaña

La clave del intento de compra, desde antes de enviarlo hasta tener respuesta: sin ella un reenvío haría otra
compra. La base no la devuelve, pero sí la traza con la que se envió, y con ella la página sabe si la compra
existe. Si la pestaña se cierra justo ahí, la compra se ve al volver.

También queda la lista de sorteos abiertos en la pestaña, mientras no haya catálogo.

## Decisiones

- **Sin el nombre del organizador.** El alta guarda el nombre comercial como nombre legal, y si es una persona
  se publicaría el suyo. Diego decidió el 29/12/2026 que es público el comercial, y desde entonces sale.
- **La dirección de compra no cambia.** El catálogo y `/rifas/[slug]` siguen con datos de ejemplo: son otro
  tramo.
- **Nada de este tramo escribe en zonas.** Reservar, cobrar y emitir siguen en las operaciones de la base.

## Fuera

La cola del personal (consulta 3), el catálogo (8) y las bases publicadas como página propia (9). Tampoco la
devolución de un cobro sin boletos, que no tiene operación.

## Cómo se comprobará

Go prueba cada ruta con el servicio simulado y contra la base real: quien compra, otra persona, el titular y
nadie. Playwright cierra la pestaña con la reserva hecha, con el cobro abierto y con la respuesta perdida, y
sigue en una nueva sin comprar dos veces. Un borrador no sale en el detalle público, y uno publicado sí.
