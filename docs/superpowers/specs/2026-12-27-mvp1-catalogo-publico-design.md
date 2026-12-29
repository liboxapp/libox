---
title: MVP1 — catálogo público con sorteos reales
status: borrador
tags: [mvp1, catalogo, sorteos, backend, frontend, diseño]
updated: 2026-12-29
description: La portada y la página pública de cada sorteo dejan los datos de ejemplo y se leen de la base, sin sesión.
---

# MVP1: catálogo público con sorteos reales

La portada y `/rifas/[slug]` enseñan sorteos inventados. Quien compra solo llega a uno real por su dirección o
por la lista que guarda la pestaña. Diego pidió el 2026-12-27 empezar por el catálogo: la
[consulta](../../equipo/mvp1-consultas-lectura.md) 8 y la 9. La 3, la cola del personal, queda para después.

El detalle público ya existe ([diseño anterior](2026-12-27-mvp1-lecturas-compra-design.md)) y trae las bases,
así que la 9 no necesita otra lectura.

## Lo que hace falta de la base

Las funciones las escribe la sesión de la base. Van dos:

1. **Los sorteos a la venta,** por páginas, del que cierra antes al que cierra después.
2. **El detalle por su dirección (`slug`) o por su código,** con lo mismo que ya devuelve por identificador.

Son `read_public_catalog` y `read_public_raffle_by_ref`. Dan la hora de cierre con las pausas sumadas, y la
segunda dice además si la venta está abierta, si pagar una reserva daría boletos y si el mercado está abierto. Si un `slug` es igual al código de otro sorteo, manda el código.

## Rutas

| Ruta | Qué devuelve | Quién |
|---|---|---|
| `GET /raffles?cursor=…&limit=…` | Los que están a la venta, sin las bases | Cualquiera, sin sesión |
| `GET /raffles/{raffle_ref}` | El detalle, como hoy, ahora también por `slug` o por código | Cualquiera, sin sesión |

Los nombres salen de V22 (`listRaffles`, `getRaffle`). El servicio no calcula, no filtra y no ordena.

## Pantallas

- **Portada.** Sorteos reales con el premio, el precio, los vendidos y el total. Dice el orden en que salen:
  «Primero los que cierran antes» (PRD, RN-188). Si no hay ninguno, lo dice. Si el servicio no responde, también.
- **Página del sorteo,** en `/sorteos/[slug]`. Trae el premio y su valor aprobado, el precio, los boletos, el
  mínimo, los plazos, quién paga el envío y las bases con su huella. Un botón lleva a la compra.
- **Un sorteo que ya no vende** conserva su página y dice en qué estado está. No ofrece comprar.
- **La lista de la pestaña desaparece.** Quien compra llega por el catálogo.
- **Cada sorteo se ve como un boleto:** el premio en la cara, y el precio y el cierre en el talón.

## Decisiones

- **«Sorteo» y no «rifa»,** también en la dirección. El PRD no usa «rifa». La web no está publicada, así que la
  dirección anterior no deja enlaces rotos.
- **Sin filtro por categoría.** Las de ejemplo (Tecnología, Viajes…) no existen en la base, y MVP1 crea todos
  los sorteos en una sola: bien físico nuevo. Filtrar por ella no separa nada.
- **Sin cuenta atrás.** El sistema de diseño (L4 §5.4) la pide con la hora del servidor y sin segundos. La fecha
  y la hora de cierre dicen lo mismo sin prisa.
- **Sin el nombre del organizador ni su RUC,** hasta que Diego decida cuál es público. La página de ejemplo sí
  los enseñaba. El 29/12/2026 decidió que es público el comercial, y desde entonces sale; el RUC, no.
- **Sin la probabilidad.** El diseño la pide junto al precio; falta que Adrián diga cómo se expresa mientras se
  siguen vendiendo boletos. Se dan los vendidos y el total.
- **Sin ganador.** El sorteo todavía no se ejecuta.
- **Los sellos de la portada no cambian,** salvo «rifas» por «sorteos». Dicen que solo organizan personas y empresas «con RUC activo» y que el
  dinero va por «pasarelas reguladas», y que cada sorteo genera una prueba criptográfica; hoy ninguna de las tres se comprueba. El texto es de Adrián
  `[LEGAL→ABOGADO]`.

## Fuera

Que la página se actualice sola cada 30 segundos, como pide la L3. Buscador, filtros por precio, directorio y perfil de organizadores, ganadores y la imagen del premio, que la
base no guarda.

## Cómo se comprobará

- Go prueba cada ruta con el servicio simulado y contra la base real.
- Playwright publica un sorteo, lo encuentra en la portada sin elegir persona, abre su página y llega a la compra.
- Un borrador no sale en la portada ni por su dirección.
- Con datos preparados: la página de uno en pausa, cancelado o terminado no ofrece comprar. Que no salgan en la
  portada lo prueba la sesión de la base, porque ninguna operación de hoy los deja así.
- También con datos preparados: si no hay sorteos, o si el servicio no responde, la portada lo dice.
