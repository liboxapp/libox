---
title: MVP1 — un sorteo, del borrador al primer boleto pagado
status: borrador
tags: [libox, mvp1, sorteos, go, diseno]
updated: 2026-12-30
description: Diseño corto del segundo hito de MVP1 - las rutas del servicio Go para los nueve pasos del sorteo, su semilla y su prueba de punta a punta.
---

# MVP1: un sorteo, del borrador al primer boleto pagado

Borrador de la sesión de código del 26/12/2026. Aprobarlo es de Diego. Sigue al
[primer hito](2026-12-26-mvp1-organizador-design.md) y no repite sus reglas. «El contrato» es
`CONTRATO_SORTEO.md`, de la sesión de la base; vive fuera del repositorio, como el esquema.

## Meta

Un organizador activo crea un sorteo, Libox lo valora, lo revisa y lo publica, y otra persona compra
un boleto y lo paga. Todo pasa por el servicio en Go. Una prueba contra la base real lo recorre y mira,
como dueño, lo que quedó. El cobro es simulado: no se habla con ningún proveedor.

**Fuera:** pasarela real, sorteo del ganador, devoluciones, rechazos de la revisión, listas y consultas.

## Partes

| Ruta | Qué es |
|---|---|
| `backend/internal/store` | Lo que comparten los agregados: transacción, reintento, errores y aviso de defectos |
| `backend/internal/raffles` | Los nueve pasos: cada uno llama a su operación |
| `backend/internal/httpapi/raffles.go` | Sus rutas |
| `local/seed_market.sql` | Mercado abierto, personal, documentos y capacidades. Lo pone el dueño |
| `e2e/raffle.spec.ts` | El camino y los tres rechazos, por HTTP |
| `src/app/organizadores/[id]/sorteos/nuevo` | La pantalla: crear el sorteo y ver sus cuentas |

## Llamadas

Todas son `POST`. «Actúa» es quien lo tiene permitido en la base: el servicio no lo comprueba.

| Paso | Ruta | Actúa | Operación | Contrato V22 |
|---|---|---|---|---|
| 2 | `/raffles` | Titular | `op_raffle_create` | `createRaffle`, con otros campos |
| 3 | `/raffles/{id}/terms` | Titular | `op_raffle_terms_draft` | **No existe** (hay un `GET`) |
| 4 | `/raffles/{id}/submit` | Titular | Puerta `SUBMIT_FOR_REVIEW` | `submitRaffle`, sin versión |
| 5.1 | `/prizes/{id}/valuations` | Valoración, Legal | `op_prize_valuation_open` | **No existe** |
| 5.2 | `/valuations/{id}/references` | Valoración, Legal, titular | `op_prize_market_reference_add` | **No existe** |
| 5.3 | `/valuations/{id}/decisions` | Valoración | `op_prize_valuation_approve` | `decideValuation`, con otra respuesta |
| 5.4 | `/raffles/{id}/valuation-gate/decisions` | Valoración, Legal | Puerta `VALUATION_APPROVED` | **No existe** |
| 6 | `/raffles/{id}/legal-gate/decisions` | Legal | Puerta `LEGAL_GATE_PASSED` | `decideLegalGate`, sin requisitos |
| 7 y 9 | `/legal/acceptances` | Titular; comprador | `op_client_document_accept` si trae `client_id`; si no, `op_legal_document_accept` | `acceptLegalDocument`, con `client_id` |
| 8 | `/raffles/{id}/moderation/decisions` | Moderación | `op_raffle_terms_freeze` y puerta `APPROVE_IMMEDIATE`, en una transacción | `decideModeration`, con las bases y el mínimo |
| 9.1 | `/orders` | Comprador | `op_order_create` | `createOrder` |
| 9.2 | `/local/orders/{id}/payments` | Comprador | `op_payment_register` | Solo local |
| 9.2 bis | `/local/orders/{id}/payment-checks` | Comprador | `op_payment_check` | Solo local. Añadida el 30/12/2026: comprueba un cobro ya abierto antes de pagarlo |
| 9.3 | `/local/payment-approvals` | El sistema | `op_payment_approve` | Solo local: hace de aviso del proveedor |

El paso 1 es el primer hito. El comprador se verifica con `/local/identity-verifications`, que ya existe.

## Reglas del servicio

- **No guarda nada.** La aplicación no puede leer sorteos, premios, valoraciones, órdenes, pagos ni boletos, y
  copiarlos a tablas propias está prohibido. Cada respuesta trae todo lo que devolvió la operación, y quien llama
  lo devuelve cuando un paso posterior lo pide: el mínimo de 5.3 y el texto de las bases van en el paso 8.
- **El texto de las bases no se toca:** ni espacios de los extremos. La base lo compara byte a byte.
- **Dinero:** céntimos como cadena decimal con su moneda, como `Money` en V22. El servicio lo convierte a entero y
  no suma, resta ni calcula nada con él.
- **Nada se da por hecho.** 5.3 responde el `outcome` y 9.3 el `applied` tal como vienen. Si un cobro no se aplica o
  falla, queda en el registro como error, con su referencia: es dinero que hay que mirar. Un aviso de cobro sigue
  adelante aunque quien lo envió corte la conexión.
- **Publicar sin congelar.** Si la petición no trae las bases, el servicio pide solo la puerta. La base lo rechaza con
  `ERR_RAFFLE_TERMS_MISSING`; el servicio no repite esa regla.
- **Idempotencia de la orden.** La clave llega en `Idempotency-Key`. El servicio la pasa con la huella del cuerpo
  recibido. Guardarla, compararla y decidir es de la base.
- **Traza.** Quien llama usa la misma `X-Trace-Id` en todo un sorteo, y otra en toda una compra.
- **Reintento.** A `40P01` se suman `55P03` y `40001`, la clase R del contrato.

| Rechazo de la base | HTTP (L3 V27, §8.2) |
|---|---|
| Mercado suspendido | 503 |
| Estado que ya cambió, clave repetida con otros datos, sin inventario, slug usado | 409 |
| Regla de negocio que no se cumple (mínimo, techo, tope, valor, referencias) | 422 |
| Permiso, compra propia o de personal interno, identidad sin verificar | 403 |
| Dato con mala forma | 400 |
| Configuración, defecto y lo no previsto | 500, con mensaje genérico |

## Pantalla

El organizador activo abre «Crear sorteo» desde su ficha. El formulario avisa, antes de enviar, de que hoy solo se
aprueban premios de hasta S/ 1.000. Al crear, enseña el rótulo, el bruto, la comisión, el neto y los boletos, y dice
que no podrá volver a verlos aquí: no hay consulta que los traiga. El bruto es lo que hace falta recaudar, no lo que
entra al venderlo todo: la base redondea los boletos hacia arriba.

## Decisiones de esta sesión

| Decisión | Qué seguí |
|---|---|
| Una sola base para los dos hitos, `esquema_mvp1_t2.sql` | Encargo §13: es un superconjunto. Las pruebas del primer hito pasan sobre ella |
| 5.3 y 5.4 son dos rutas | Contrato §4: una operación por transacción. Si 5.4 falla, se repite sola |
| Quien no es personal actúa como `CLIENT_OWNER` | Contrato, pasos 2 a 4. No hay gestores: ninguna operación los da de alta |
| `ERR_OPER_TERMS_MISMATCH` y el mínimo distinto son 422, no 500 | El contrato los da por defecto del servicio, pero aquí el dato lo trae quien llama |
| Crear no responde el estado, que V22 sí pide | Contrato, paso 2: repetirlo devuelve el mismo sorteo aunque ya se haya enviado, y la operación no dice en qué estado está |
| `ERR_RAFFLE_SLUG_TAKEN` para `23505` en `ux_raffles_slug` | Código propio: la base no da ninguno |
| Suspender el mercado lo hace la prueba, como dueño, con una función de la semilla | Contrato, paso 9 y §5: la aplicación no puede |

## Huecos del contrato V22

1. `RaffleDraft` no trae el neto que quiere recibir el organizador, la fecha de fin, la ruta del premio no reclamado
   ni el premio; la base los exige.
2. No hay ruta para redactar las bases, abrir una valoración, añadir una referencia ni pasar la puerta de valoración.
3. `decideValuation` no devuelve el mínimo del sorteo, y publicar lo pide.
4. Las decisiones piden `expected_version`; ninguna operación la recibe.

## Límites que se aceptan

- Un sorteo que recauda demasiado para lo que vale el premio solo se rechaza al publicar. El techo es configuración que
  la aplicación no lee, y el borrador no se puede cambiar.
- Unas bases de casi 32 KiB, llenas de acentos, no caben al publicar si quien llama escribe los acentos como `\u00f1`:
  el cuerpo pasa de 64 KiB. En UTF-8 caben.
- La fecha de fin no puede haber pasado, pero la ventana de 24 horas a 30 días es configuración que la aplicación no
  lee. La pantalla la avisa. Si la fecha no la cumple, el sorteo se queda sin publicar y no tiene arreglo.
- Si se pierde la respuesta de un paso, sus datos no se recuperan. Repetir crear, valorar u ordenar los devuelve.
- No hay lista de sorteos, ni «mis boletos», ni número de boleto.
- La mediana de las referencias no se propone: no hay pantalla de valoración.
- La plantilla de las bases es de ensayo. `[LEGAL→ABOGADO]`

## Pruebas

| Capa | Qué cubre |
|---|---|
| Go, sin base | Entradas, dinero, errores a HTTP, lo que se pasa a cada operación |
| Go, con base | Cada paso con su rechazo, la transacción de publicar, `outcome` y `applied` |
| Playwright, por HTTP | El camino entero y los tres rechazos, mirados como dueño |
| Playwright, en el navegador | La pantalla |
