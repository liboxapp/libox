---
title: MVP1 — cola de revisión del personal
status: borrador
tags: [mvp1, sorteos, personal, backend, frontend, diseño]
updated: 2026-12-29
description: Una página para que Valoración, Legal y Moderación encuentren los sorteos que esperan su paso, sin buscar por organizador.
---

# MVP1: cola de revisión del personal

Hoy el personal llega a un sorteo por la ficha de su organizador: para saber si algo espera, tiene que abrirlas
una a una. Es la [consulta](../../equipo/mvp1-consultas-lectura.md) 3, y Diego dijo el 2026-12-28 que se pidiera
a la base. Está programado desde el 2026-12-29.

## Lo que da la base

La sesión de la base cerró la lectura el 2026-12-29: `read_staff_review_queue`. La tiene verificada, a falta de que
Diego la confirme, y está fuera del repositorio.

| Estado del sorteo | Lo ven | Quién lo saca de ahí |
|---|---|---|
| `PENDING_VALUATION` | Valoración, Legal y superadministrador | Valoración aprueba el valor y lo pasa a Legal. Esto último también puede hacerlo Legal, aunque la página no se lo ofrece |
| `PENDING_LEGAL` | Legal y superadministrador | Legal |
| `PENDING_APPROVAL` | Moderación y superadministrador | Moderación |

- **La base comprueba el subrol.** Quien no ve la cola recibe `ERR_RBAC_FORBIDDEN`. Ni Go ni la web filtran.
- **Cada fila** trae título, código, estado, mercado, organizador, boletos en total y desde cuándo espera.
- **Orden:** primero el que más espera, contado desde que entró en ese paso.
- **El cursor es una posición,** como en el catálogo: esa fecha, con sus microsegundos, y el identificador. El
  último de una página puede salir de la cola antes de que se pida la siguiente.

## Ruta

| Ruta | Qué devuelve | Quién |
|---|---|---|
| `GET /staff/raffles/pending?cursor=…&limit=…` | Los de todos los pasos que ve quien pregunta | Valoración, Legal, Moderación y superadministrador, con el subrol en vigor |

- **403** si el subrol no ve la cola; **400** si el límite o el cursor no valen. El límite va de 1 a 100, 20 si no se
  dice, y a la base se le pide siempre sin filtrar por estado.
- El cursor sale en una sola cadena, y la web lo devuelve como llegó.
- V22 no trae la ruta: es un hueco del contrato. El nombre es provisional.

## Pantalla

- **`/organizadores/revision`,** con el título «Sorteos por revisar». Se llega desde la lista de organizadores y
  desde la página de cada sorteo, y solo ve el enlace el personal que ve algún paso. La web lo sabe preguntando por
  la cola: si la respuesta es un 403, no hay enlace. Si falla de otra forma, o tarda más de dos segundos, el enlace sigue, y la cola
  dirá qué pasa.
- **Cada fila:** el título, que lleva a la página del sorteo; el organizador; en qué paso está, porque Legal ve
  dos y el superadministrador los tres, y desde cuándo espera.
- **Sin botones para resolver.** Eso se hace en la página del sorteo, que ya enseña cada formulario solo a quien le
  toca. A Legal no le ofrece aprobar el valor, y así tiene que seguir: la base rechaza esa petición, salvo si el
  valor se aleja mucho de los precios encontrados. Entonces la mide, y puede dejar el premio rechazado para siempre.
- **El organizador** sale con su nombre comercial, `client_trade_name`. Si es nulo, con `client_legal_name`.
- **Vacía:** «No hay sorteos por revisar.»
- **Al terminar un paso** el sorteo sigue abierto, como hoy, y la página ofrece volver a la cola, justo debajo de los
  pasos.
- **Quien no la ve** y escribe la dirección lee que no tiene permiso.

## Decisiones

- **Una sola lista, sin filtro por paso.** Cada subrol recibe los pasos que ve.
- **Ver no es poder resolver.** El superadministrador no resuelve ninguno, y la página del sorteo ya dice a quién le
  toca.
- **Sin asignar ni reservar.** Si dos personas abren el mismo sorteo, la base deja pasar una decisión y rechaza la
  otra, y la página ya enseña ese rechazo.
- **Sin plazos ni avisos de retraso.** Los plazos de revisión son de negocio (Adrián). Se da la fecha de entrada.
- **Sin compras a medias.** Una lista de cobros sin boletos es otra consulta y otra persona.

## Límite: sorteos que no salen de la cola

Hoy ninguna operación saca de la valoración un premio de más de S/ 1.000, ni uno cuyo valor se aleja demasiado de los
precios encontrados. Como el orden es por antigüedad, acabarán en las primeras filas, y la fila no los distingue.
La página del sorteo sí lo dice, pero no desde el principio: lo primero, cuando se abre la valoración, y lo segundo,
cuando alguien pide aprobar el valor. La salida es una operación de la base, no un filtro aquí:
esconderlos haría creer que no existen.

También salen los de un organizador o un mercado suspendidos, y su paso puede fallar. Y un sorteo que entra mientras
se pasan páginas puede no salir hasta volver a la primera.

## Fuera

Expedientes de organizador por revisar, filtros, búsqueda y contadores en la cabecera.

## Cómo se comprobará

- Go prueba la ruta con el servicio simulado y contra la base real, con cada subrol. Inés Cárdenas es la persona de
  prueba que hace de superadministradora.
- Playwright envía un sorteo a revisión, lo encuentra en la cola de Valoración, da sus dos pasos y lo encuentra en la
  de Legal. En la de Valoración ya no está. El premio vale hasta S/ 1.000 y sus precios no se desvían.
- El titular del organizador no puede leer la cola, y su lista no enseña el enlace.
- Legal abre un sorteo en valoración desde la cola y no encuentra cómo aprobar el valor.
- Con datos preparados: cola vacía, dos páginas y servicio sin responder.

## Quién lo integra

Diego: decide quién ve qué, y eso es un permiso ([flujo](2026-12-27-flujo-agente-integra-design.md)). Antes tiene que
confirmar la lectura; lo primero, quién ve cada paso.
