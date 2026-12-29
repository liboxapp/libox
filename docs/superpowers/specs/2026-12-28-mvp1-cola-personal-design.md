---
title: MVP1 — cola de revisión del personal
status: borrador
tags: [mvp1, sorteos, personal, backend, frontend, diseño]
updated: 2026-12-28
description: Una página para que Valoración, Legal y Moderación encuentren los sorteos que esperan su paso, sin buscar por organizador.
---

# MVP1: cola de revisión del personal

Hoy el personal llega a un sorteo por la ficha de su organizador: para saber si algo espera, tiene que abrirlas
una a una. Es la [consulta](../../equipo/mvp1-consultas-lectura.md) 3, y Diego dijo el 2026-12-28 que se pidiera
a la base. Este diseño no está programado.

## Lo que hace falta de la base

Una lectura con los sorteos que esperan el paso de quien pregunta. La escribe la sesión de la base; el nombre y
la firma los decide ella.

- **Cada quien, su paso:** Valoración, `PENDING_VALUATION`; Legal, `PENDING_LEGAL`; Moderación,
  `PENDING_APPROVAL`. Es una propuesta a partir del PRD (AD-01 y AD-02), a falta de que la base la contraste con
  el canon.
- **Orden:** primero el que más espera, contado desde que entró en ese paso.
- **Cada uno:** título, código, estado, organizador, boletos en total y desde cuándo espera.
- **El cursor es una posición,** como en el catálogo: el último de una página puede salir de la cola antes de
  que se pida la siguiente.
- **Quién puede leerla lo decide la base,** con el subrol en vigor. Ni Go ni la web filtran.

## Ruta

| Ruta | Qué devuelve | Quién |
|---|---|---|
| `GET /staff/raffles/pending?cursor=…&limit=…` | Los que esperan el paso de quien pregunta | Personal con un subrol de revisión en vigor |

V22 no la trae: es un hueco del contrato. El nombre es provisional.

## Pantalla

- **`/organizadores/revision`,** con el título «Por revisar». Se llega desde la lista de organizadores, y solo ve
  el enlace el personal que tiene un paso.
- **Cada fila:** el título, que lleva a la página del sorteo; el organizador, y desde cuándo espera. Allí ya está
  el formulario del paso.
- **Vacía:** «No hay sorteos esperando tu revisión.»
- **Al terminar un paso** el sorteo sigue abierto, como hoy, y la página ofrece volver a la cola.

## Decisiones

- **Una cola por persona, no un tablero de todas.** Cada subrol ve lo que puede resolver.
- **Sin asignar ni reservar.** Si dos personas abren el mismo sorteo, la base deja pasar una decisión y rechaza la
  otra, y la página ya enseña ese rechazo.
- **Sin plazos ni avisos de retraso.** Los plazos de revisión son de negocio (Adrián). Se da la fecha de entrada.
- **Sin compras a medias.** Una lista de cobros sin boletos es otra consulta y otra persona.

## Fuera

Expedientes de organizador por revisar, filtros, búsqueda y contadores en la cabecera.

## Cómo se comprobará

- Go prueba la ruta con el servicio simulado y contra la base real.
- Playwright envía un sorteo a revisión, lo encuentra en la cola de Valoración, da el paso y lo encuentra en la de
  Legal. En la primera ya no está.
- El titular del organizador no puede leer la cola, y su lista no enseña el enlace.
- Con datos preparados: cola vacía, dos páginas y servicio sin responder.

## Quién lo integra

Diego: decide quién ve qué, y eso es un permiso ([flujo](2026-12-27-flujo-agente-integra-design.md)).
