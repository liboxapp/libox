---
title: MVP1 — pantallas del sorteo, de las bases al primer boleto pagado
status: borrador
tags: [mvp1, sorteos, frontend, diseño]
updated: 2026-12-27
description: Qué pantallas recorren el sorteo después de crearlo, dónde se guarda lo que la aplicación no puede leer y qué pasa cuando se pierde una respuesta.
---

# MVP1: pantallas del sorteo

> **Cambió el mismo día:** el sorteo ya se lee de la base y no de la pestaña. Donde difieran, manda el
> [diseño de las lecturas](2026-12-27-mvp1-lecturas-sorteo-design.md). Lo de la compra sigue igual.

El servicio ya hace los trece pasos ([diseño del sorteo](2026-12-26-mvp1-sorteo-design.md)), pero la
pantalla se queda en crear el borrador. Este tramo añade el resto, hasta el primer boleto pagado.
Las hace esta sesión: Diego decidió el 2026-12-27 que Adrián se encarga solo de documentos.

## Qué se construye

- **`/organizadores/sorteos/[raffleId]`:** el camino del sorteo, en orden. En cada paso actúa una
  persona. Si la elegida arriba es otra, la página dice a quién le toca y ofrece actuar como ella.
- **`/organizadores/sorteos/[raffleId]/comprar`:** verificar la identidad, aceptar el reglamento,
  reservar boletos y pagarlos (simulado).
- **«Sorteos de esta pestaña»**, en la lista y en la ficha del organizador, para volver a ellos.

| Paso | Quién | Llamadas |
|---|---|---|
| Bases | Titular | `terms` |
| Declaración jurada | Titular | `legal/acceptances` |
| Envío a revisión | Titular | `submit` |
| Valoración | Valoración | `valuations`, `references` (dos comercios o más), `decisions`, `valuation-gate` |
| Revisión legal | Legal | `legal-gate` |
| Publicación | Moderación | `moderation/decisions`, con las bases y el mínimo |

La declaración jurada va antes del envío, para que el titular lo haga todo seguido. La base la
admite en cualquier estado y solo la exige al publicar.

## Decisiones

- **Lo que se sabe del sorteo se guarda en la pestaña** (`sessionStorage`). La aplicación no puede leer
  sorteos, compras ni boletos, y copiarlos a tablas propias está descartado. Es un límite, y la página
  lo dice: al cerrar la pestaña se pierde. Descartado `localStorage`: sobreviviría a la base, que se
  borra en cada arranque. Nada depende de fiarse del navegador, porque la base vuelve a comprobar las
  bases, el mínimo y quién actúa.
- **Lo que se envía se guarda antes de enviarlo.** Si la respuesta se pierde o se recarga la página a
  medias, la pantalla lo dice y solo ofrece reenviar lo mismo: las mismas bases, la misma aprobación, la
  misma compra. Con otros datos no se sabría cuál tiene la base. Mientras las bases estén en duda, el
  sorteo no avanza, porque publicar compara el texto.
- **Un cambio de estado repetido da «cambió de estado».** Si la vez anterior no hubo respuesta, la
  pantalla lo toma como hecho. Los precios y la declaración jurada se pueden repetir sin guardar nada.
- **Pagar son dos envíos:** abrir el cobro y cobrarlo. La referencia se guarda entre los dos, así que
  repetir el pago repite el mismo aviso, y la base lo aplica una vez. Con la referencia guardada no se
  ofrece empezar otra compra, porque la primera puede estar pagada.
- **La compra lleva una clave** que también se guarda antes de enviar. La web no hace ningún otro
  control de duplicados: es de la base.
- **La web no calcula dinero.** Enseña los importes que devuelve el servicio. Solo compara el valor
  aprobado con el declarado, para pedir confirmación si es menor, como pide el contrato del paso 5. La confirmación vale para ese
  importe: si cambia, se pide otra vez.
- **Un cobro sin boleto se dice tal cual:** el pago entró, no hay boletos y no hay que pagar otra vez.
- **Un callejón sin salida se dice en su sitio:** premio de más de S/ 1,000, valoración rechazada o
  pendiente de segunda firma. Hay que crear otro sorteo.

## Límites

- Sin número de boleto, sin lista de sorteos ni «mis boletos»: la aplicación no puede leerlos.
- Si se pierde la respuesta que abre el cobro, su referencia no se recupera: se empieza otra compra y la
  anterior vence sola. En ese punto todavía no se cobró nada.
- Duplicar la pestaña copia lo que sabe, y desde ahí cada copia va por su lado. Si las dos cambian el
  mismo sorteo, una se queda atrás y puede no poder seguirlo.
- El reglamento y la declaración jurada son documentos de ensayo, sin texto. `[LEGAL→ABOGADO]`

## Cómo se comprueba

Vitest cubre las reglas del camino y cada acción con el servicio simulado: lo que envía, lo que
aprende y las respuestas perdidas. Playwright recorre las pantallas contra la base real, del borrador al
boleto, y comprueba en la base lo que quedó. Además prueba el cobro con el mercado suspendido, el
premio que no se puede aprobar, y las respuestas perdidas de las bases, el envío, la aprobación, la
reserva y el pago, también recargando antes de que lleguen.
