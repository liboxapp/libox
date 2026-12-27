---
title: MVP1 — leer la compra de la base
status: borrador
tags: [mvp1, compras, boletos, backend, frontend, diseño]
updated: 2026-12-27
description: Cuatro lecturas para seguir una compra sin depender de la pestaña, ver los boletos, saber qué documentos faltan y abrir un sorteo sin ser de su organizador.
---

# MVP1: leer la compra de la base

El sorteo ya se lee de la base ([diseño anterior](2026-12-27-mvp1-lecturas-sorteo-design.md)). La compra
todavía se recuerda en la pestaña: si se cierra, se pierde, y quien compra solo puede abrir un sorteo que
esa pestaña ya conocía. Diego aprobó el 2026-12-27 pedir las cuatro
[consultas](../../equipo/mvp1-consultas-lectura.md) que lo resuelven: la 5, la 6, la 7 y el detalle de la 8.

Las funciones las escribe la sesión de la base. **Las firmas están pendientes:** lo de abajo dice qué
necesita cada pantalla, y se ajusta al contrato cuando llegue.

## Rutas

| Ruta | Qué devuelve | Quién |
|---|---|---|
| `GET /raffles/{id}` | El sorteo publicado, con sus bases y el mínimo en boletos | Cualquiera, sin sesión |
| `GET /raffles/{id}/orders` | Las compras propias en ese sorteo, con su último pago | Quien compra |
| `GET /tickets` | Los boletos propios, por sorteo | Su dueño |
| `GET /legal/pending` | Los documentos que faltan para comprar, publicar o verificarse | Cada uno, lo suyo |

- Las rutas y los nombres se cotejan con V22 al escribirlas. La lista de compras no existe en V22.
- **El servicio no calcula ni filtra,** igual que en las lecturas del sorteo.
- **Lo ajeno y lo que no existe dan 404,** o una lista vacía.

## Pantallas

- **Página de compra.** Lee el sorteo por el detalle público y la compra por la suya. Ya no hace falta haber
  abierto el sorteo antes en esa pestaña.
- **La compra que se retoma es la última que sigue viva:** la reserva en vigor, el cobro abierto o el cobro que
  entró sin boletos. Si no hay ninguna, se empieza otra y las pagadas se ven debajo.
- **Dinero sin boletos.** Se dice siempre, también al volver otro día: «no pagues otra vez».
- **Mis boletos.** Pantalla nueva: por sorteo, los números y el estado de cada uno. Un boleto anulado sale como
  anulado. Al terminar de pagar se enseñan los números.
- **Documentos.** La página pide los que diga la base. Si uno no tiene versión en vigor, lo dice y no pide
  aceptarlo. El texto sigue sin existir: se acepta un documento de ensayo `[LEGAL→ABOGADO]`.

## Qué queda en la pestaña

Solo la clave del intento de compra, desde antes de enviarlo hasta tener respuesta. La base no la devuelve, y
sin ella un reenvío haría otra compra. Si la pestaña se cierra justo ahí, la compra aparece en la lista: antes
de ofrecer otra, la página enseña la que hay.

## Decisiones

- **Sin el nombre del organizador.** El alta guarda el nombre comercial como nombre legal, y si es una persona
  se publicaría el suyo. Lo tiene que decidir Diego.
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
