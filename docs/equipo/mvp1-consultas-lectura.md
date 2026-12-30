---
title: MVP1 — consultas que la base tiene que dar
status: borrador
tags: [mvp1, base-de-datos, sorteos]
updated: 2026-12-30
description: Las nueve lecturas que necesitan las pantallas, qué datos trae cada una, quién puede verla, qué no debe salir y qué le falta al contrato V22.
---

# MVP1: consultas que la base tiene que dar

La aplicación podía crear, publicar y vender un sorteo, pero no volver a leerlo. Este es el encargo para
quien lleve la base, y no trae SQL.

**Decisión de Diego del 27/12/2026:** se leen con funciones, y se empieza por la 1, la 2 y la 4. Las
tablas reservadas siguen cerradas. Ese mismo día aprobó seguir con la compra: la 5, la 6, la 7 y el detalle
de la 8 ([diseño](../superpowers/specs/2026-12-27-mvp1-lecturas-compra-design.md)), y después el catálogo
de la 8 y la 9 ([diseño](../superpowers/specs/2026-12-27-mvp1-catalogo-publico-design.md)).

**Estado:** el servicio y las pantallas ya usan las siete ([diseño](../superpowers/specs/2026-12-27-mvp1-lecturas-sorteo-design.md)
de las tres primeras). La sesión de la base las tiene verificadas, a falta de que Diego las confirme. El
catálogo ya funciona con sus dos funciones, también verificadas y sin confirmar. La 9 no pide otra función: las
bases vienen en el detalle. La 3 se pidió a la base el 28/12/2026 y está en uso desde el 29/12, también verificada
y sin confirmar ([diseño](../superpowers/specs/2026-12-28-mvp1-cola-personal-design.md)).

**Quién organiza.** Diego decidió el 29/12/2026 que lo público enseña el nombre comercial. Lo da otra función,
`read_public_raffle_organizer`, que se lee junto al catálogo y al detalle. Nunca trae el nombre legal: si no hay
comercial, la página no dice quién organiza. La base la verificó ese día y Diego la confirmó el 30/12. El nivel
del organizador sigue sin salir.

Medido el 27/12/2026 sobre `esquema_mvp1_t2.sql`, antes de las funciones, en PostgreSQL 17. «V22» es el contrato OpenAPI, y
«L3» y «PRD», la V27 y la V28 de rev12. Están fuera del repositorio.

## Por qué con funciones

`raffles`, `prizes`, `prize_valuations`, `orders`, `payments` y `tickets` están reservadas a Diego
(clase `reservado_humano`). Las legales no tienen clase y también están cerradas. Había dos caminos:

| | Funciones de lectura (elegido) | Permiso de lectura sobre las tablas |
|---|---|---|
| Qué se abre | Una función por consulta; las tablas siguen cerradas | Las tablas, enteras o por columnas |
| Quién filtra | La base, con la persona que recibe, como las `op_*` | Solo el servicio en Go |
| Si el servicio se equivoca | Salen los campos de una consulta | Sale cualquier fila: la base no tiene políticas por fila |
| Coste | Cada campo nuevo pide cambiar una función | Menos trabajo ahora |

Pesa sobre todo que `orders` guarda la IP del comprador y `payments`, huellas de quien paga.

## Las nueve consultas

De la 1 a la 7 quitan la dependencia de la pestaña. La 8 y la 9 sustituyeron el catálogo de ejemplo.

| N.º | Consulta | Pantalla | Quién la ve | En V22 |
|---|---|---|---|---|
| 1 | Un sorteo en gestión | `/organizadores/sorteos/[raffleId]` | Miembros activos de su organizador; personal, salvo los dos subroles conductuales | `getRaffleManagement`, incompleta |
| 2 | Sorteos de un organizador | Ficha del organizador y lista | Los de la 1 | **No existe** (PRD, CL-09) |
| 3 | Sorteos por revisar | Nueva, para el personal | Personal, según el paso | **No existe** (PRD, AD-01 y AD-02) |
| 4 | Una valoración | La de la 1 | Los de la 1, menos el operador del organizador, Finanzas y Cumplimiento | `getValuation`, incompleta |
| 5 | Mis compras de un sorteo, y una compra | `…/comprar` | Solo quien compra | `getOrder`; la lista **no existe** |
| 6 | Mis boletos | Nueva, y el final de `…/comprar` | Solo su dueño | `listTickets` y `getRaffleTickets` |
| 7 | Qué documentos faltan por aceptar | `…/comprar` y la declaración jurada | Cada uno, lo suyo | `getLegalGate`, `listLegalDocuments` y `getLegalDocumentVersion` |
| 8 | Catálogo y detalle públicos | `/` y `/sorteos/[slug]` | Cualquiera | `listRaffles` y `getRaffle` |
| 9 | Bases publicadas | `/sorteos/[slug]` | Cualquiera | `getRaffleTerms` |

Quién las ve sale de L3 §7.1, salvo en tres: la 2 y la 3 son propuesta mía, y la 7 consta como propuesta en V22.

## Qué trae cada una

1. **Sorteo en gestión.** De `raffles`: `id`, `raffle_code`, `slug`, `title`, `status`, `client_id`,
   `ticket_price`, `total_tickets`, `gross_required`, `libox_fee_amount`, `client_net_amount`, `currency`,
   `end_at`, `published_at` y `trace_id`. Del premio: `id`, `title`, `description`, `category` y
   `declared_value`. Además, el identificador de su valoración, si la declaración jurada está aceptada y,
   de las bases, el texto exacto, su huella y si están congeladas.
   **El mínimo:** hasta que se congelan las bases no está guardado, y publicar lo pide. Lo calcula
   `raffle_viability_threshold` con lo que ya hay en la fila; que lo devuelva la consulta, para que ni Go
   ni la web hagan la cuenta. Sin valor aprobado va nulo, porque la función da error.
2. **Sorteos de un organizador.** `id`, `raffle_code`, `title`, `status`, `end_at`, `published_at`,
   `total_tickets` y boletos vendidos. Filtro por estado; del más reciente al más antiguo.
3. **Sorteos por revisar.** `id`, `raffle_code`, `title`, `status`, `total_tickets`, el mercado, el organizador y
   desde cuándo espera. Valoración ve `PENDING_VALUATION`; Legal, ese y `PENDING_LEGAL`; Moderación,
   `PENDING_APPROVAL`; el superadministrador, los tres.
4. **Valoración.** `id`, `band`, `declared_value`, `outcome`, `approved_value`, `median_reference`,
   `deviation_bp` y los precios encontrados: comercio, enlace, precio, fecha y de qué parte es.
5. **Compra.** `id`, `raffle_id`, `quantity`, `status`, `unit_price`, `gross_amount`, `cash_amount`, `currency`,
   `reserved_until`, `paid_at` y `trace_id`; su último pago (`id`, `provider`, `provider_reference`,
   `status`) y los números de sus boletos. También `display_status`, con las reglas de L3 §11.2.
   La lista por sorteo hace falta para encontrar la compra a medias si se perdió la respuesta.
6. **Mis boletos.** Por sorteo: `raffle_id`, `raffle_code`, `title`, `status`, `end_at`, los números, el estado
   de cada boleto, y cuántos hay vendidos y en total. Un boleto anulado sale como anulado, no desaparece.
   `end_at` no suma las pausas. Con la 3 la base entregó `read_public_raffle_sale`, que da la hora de cierre
   con ellas, y es la que enseña la pantalla.
7. **Documentos.** De lo que falta: código, versión, título, `body_uri`, `body_hash` y motivo. La función
   `legal_gate_missing` ya existe y la aplicación puede llamarla, pero falla con `permission denied` porque
   lee tablas cerradas. MVP1 usa `PURCHASE`, `PUBLISH_RAFFLE` e `IDENTITY_VERIFICATION`.
   El texto no está en la base: `body_uri` apunta a un almacén que no existe todavía. `[LEGAL→ABOGADO]`
8. **Catálogo y detalle.** `raffle_code`, `slug`, `title`, `status`, `ticket_price`, `end_at`, el premio (título,
   descripción, categoría y valor aprobado), el organizador (nombre comercial y nivel), el mínimo **en
   boletos**, y los boletos vendidos, disponibles y totales. V22 pide más, como el envío por zona.
9. **Bases publicadas.** Versión, texto, huella y fecha de publicación.

## Las tres primeras

Son `read_raffle_management`, `read_client_raffles` y `read_prize_valuation`. Siguen la forma de las `op_*`:
`SECURITY DEFINER`, ruta fija y solo ejecutables por `libox_app`. Reciben quién actúa y con qué subrol.

| | 1. Sorteo | 2. Sorteos del organizador | 4. Valoración |
|---|---|---|---|
| Recibe además | Sorteo | Organizador, estados (opcional), cursor y límite | Valoración |
| Devuelve | Una fila o ninguna | De cero a `límite` filas | Una fila o ninguna |
| Orden | – | `created_at` e `id`, descendente. El cursor es el último sorteo recibido | Precios, por fecha e `id` |
| Miembro | Titular, gestor, operador o lector, activo | Los mismos | Los mismos, menos el operador |

- **Subrol del personal que no está en vigor:** `ERR_RBAC_FORBIDDEN`, como en las `op_*`. **Miembro de otro
  organizador, o identificador que no existe:** ninguna fila.
- La 1 no trae el valor aprobado ni el resultado: los da la 4, que ven menos personas. Como del mínimo se
  despeja ese valor, antes de publicar tampoco lo reciben el operador, Finanzas ni Cumplimiento.
- La 4 no dice qué precios siguen vigentes: van todos con su fecha, y cuáles cuentan lo decide la base.
- En la 2, los vendidos son `tickets_issued` menos `tickets_voided`.
- En la 4, los precios van en la misma respuesta. La aplicación ya puede leer `prize_market_references`, pero
  en dos lecturas el resultado y los precios podrían no cuadrar.

## Reglas para todas

- **Lo ajeno y lo que no existe responden igual:** ninguna fila, y el servicio da un 404.
- **La base comprueba el subrol del personal**, como en las `op_*`. No se fía del que le pasan.
- **Público es lo que tiene `published_at`.** No sirve `raffle_state_is_published` sola: para `CANCELLED`
  devuelve nulo.
- **Una pantalla, una consulta:** si el estado y los contadores llegan en dos, pueden no cuadrar.
- **Solo leen:** ni bloquean filas ni escriben.
- **Listas por páginas:** cursor y límite de 1 a 100, 20 si no se dice (L3:7021).
- **Dinero en céntimos enteros con su moneda.** Las cuentas y los contadores los hace la base:
  `tickets_reserved` ya incluye los emitidos (L3:1344), así que restar los dos daría de menos.

## Qué no debe salir

- **A nadie, por estas consultas:** `ip_address` y `device_id` de la compra, `payer_document_hash`,
  `payer_instrument_hash`, `provider_status_raw`, `client_request_hash` ni los campos `_enc`.
- **Al organizador:** quién compró, cuántos boletos tiene cada persona, `review_reason` y `external_checks`.
  V22 no trae ninguno.
- **A quien compra:** nada de otros participantes, ni el reparto de boletos (L3 §11.3).
- **Al público:** borradores, `viability_amount`, lo recaudado, la comisión, el neto, `trace_id`, `tax_id` ni
  `legal_name`.

## Huecos que hay que resolver

| Hueco | De quién depende |
|---|---|
| V22 no trae la lista del organizador, la cola del personal ni las compras propias | Diego: contrato |
| V22 exige `version` en el sorteo y en la valoración, y esas tablas no tienen esa columna | Diego: contrato o base |
| `getRaffleManagement` no trae las cuentas, el mínimo, el valor declarado ni la valoración. `getValuation` no trae los precios ni la mediana | Diego: contrato |
| `getRaffleTerms` admite 2.000 caracteres; el servicio acepta bases de hasta 32 KiB | Diego y el abogado |
| **Nombre legal del organizador.** El público es el comercial (Diego, 29/12/2026), y el alta lo guarda en `trade_name`. Nada pide el legal, así que `legal_name` recibe el mismo texto | Diego: alta |
| Si entra un cobro y no se emite boleto, el motivo solo lo da la respuesta: `payments` no tiene dónde guardarlo | Diego: base |
| V22 no dice quién ha entrado: las pantallas lo leen de `GET /auth/session`, que no está en el contrato | Diego: contrato |
| V22 y L3 no prevén que el proveedor de acceso no responda: el servicio da 503 `ERR_AUTH_UNAVAILABLE` | Diego: contrato |
| No hay índice de `prize_valuations` por premio ni de `raffles` por estado de revisión | Diego: base |

## Cómo se sabrá que están bien

- Rosa ve sus sorteos y no los de otro organizador; con un identificador ajeno recibe lo mismo que con uno
  inventado. Elena no ve la compra ni los boletos de otra persona.
- Patricia, Hugo y Nadia ven su cola. Quien dice tener un subrol que no tiene no ve nada.
- Sin sesión no sale ningún borrador, y un sorteo publicado y después cancelado sí sale.
- El mínimo que devuelve la 1 es el que acepta publicar.
- Las tablas reservadas siguen dando `permission denied` a la aplicación.
- Tras cerrar la pestaña, el sorteo y la compra se retoman donde estaban, y se ve el número de boleto.

## En qué orden

1. **La 1, la 2 y la 4 (en uso):** el sorteo se retoma sin depender de la pestaña.
2. **La 5, la 6, la 7 y el detalle de la 8 (en uso):** lo mismo para la compra.
   Quien compra no es del organizador, así que lee el sorteo por el detalle público.
3. **El catálogo de la 8 y la 9 (en uso):** el fin de los datos de ejemplo.
4. **La 3 (en uso):** la cola del personal.
