---
title: Decisiones de Diego del 13 de diciembre
status: aprobado
tags: [decisiones, rev9, rev10, l3, esquema, bateria, t-22, g4, g31, f3-2]
updated: 2026-12-13
description: Diego acepta 1,25× como suelo general, confirma las 17 propuestas técnicas de rev9, fija diez decisiones técnicas sobre los prototipos de Adrián y pide emitir rev10, que las inscribe.
---

# Decisiones del 13 de diciembre de 2026

Origen: respuestas de Diego del 2026-12-13, una a una, a las decisiones técnicas que
tenía pendientes. Los documentos que se citan (PRD V25 y L3 V24) son los del paquete rev9,
que vive fuera del repositorio; los números entre paréntesis son líneas de esos documentos.

## Negocio y proceso

1. **El suelo general es 1,25×.** Diego acepta el múltiplo que Adrián ratificó el 12/12
   (doc 20 de Outline). Se cierra la reserva C-1 y el mínimo de 1,45 del
   [04/10](decisiones-2026-10-04.md) deja de sostenerse como discrepancia. El esquema V20
   ya aplica 1,25× como suelo derivado de la comisión del 20 %.
2. **La base de trabajo es el último paquete emitido, hasta que se firme el acta
   ACT-R6-01.** Diego propuso rev9 y, ese mismo día, pidió emitir rev10 con estas
   decisiones dentro: desde su emisión la base es rev10. Falta que Adrián lo confirme.
3. **Estado del arranque.** No existe otro repositorio ni otra rama con código del
   backend, y ninguno de los bloques A5, B6, D14, H38 y H34 ha empezado: `src/` sigue
   congelado hasta la emisión conjunta, el acta y D1.

## Las 17 propuestas técnicas de rev9

Quedan confirmadas las 17 marcas `[PROPUESTA TÉCNICA · confirma Diego]`. Dos solo aplican
si Adrián decide antes la cuestión de negocio de la que dependen.

| # | Propuesta | Qué fija |
|---|---|---|
| 1 | Proveedor de identidad degradado (L3 824) | Se usa el primero activo; uno degradado solo si no queda otro. La marca la pone una persona |
| 2 | Gramática de las reglas de riesgo (L3 2837) | Forma JSON de catálogo cerrado. Diego fija el catálogo de métricas con la primera semilla |
| 3 | Dispositivo en la aceptación legal (L3 3597) | El servidor resuelve siempre el dispositivo; nunca queda vacío |
| 4 | Estados de «venta abierta» en la suspensión (L3 3729) | Cinco estados de venta abierta o por abrir y cuatro de venta cerrada sin ejecutar |
| 5 | `defect_scope` (L3 3730) | Campo aparte para el defecto del motor. Solo aplica si Adrián decide que congela los sorteos con venta cerrada |
| 6 | Tope de la suspensión (L3 3731) | Disparador propio `SUSPENSION_CAP_EXCEEDED`. Solo aplica si Adrián decide que la suspensión consume el tope |
| 7 | Suspensión de la serie T7 (L3 3791) | Estado `SUSPENDED` y contador de cancelaciones consecutivas |
| 8 | Bytes del hash de la sala (L3 3841) | JSON canónico (RFC 8785) y SHA-256, calculado en la base. PostgreSQL no trae esa serialización: se escribe a mano |
| 9 | Baliza secundaria (L3 3945) | La del NIST, por ser de otro operador. Antes de fijarla se comprueba su historial de disponibilidad |
| 10 | Cobro tardío sin boletos (L3 4322) | Asientos T-01 y T-02, devolución al medio original y orden a `REFUNDED`. El tratamiento contable lo valida el contador |
| 11 | Instantes de L-05 (L3 4391) | Congelamiento = creación del compromiso; contracargo = asiento T-13 |
| 12 | Modelo de `SignatureRequest` (L3 4611) | Tabla propia, con la huella del contenido firmado |
| 13 | Huella de `LEGAL_ANNOUNCE` y `LEGAL_PUBLISH` (L3 4613) | La segunda firma de la re-aceptación va dentro de `LEGAL_ANNOUNCE` |
| 14 | Canal del indicador de comisiones perdidas (L3 4997) | Canal = proveedor y método; periodo = mes calendario del mercado |
| 15 | Notificación de apagado (PRD 826) | Se encola en la misma transacción; alarma si una hora después no salió |
| 16 | Nombres del contrato (OpenAPI V19) | `MARKET_SUSPEND`, `INTERNAL_ACCOUNT_SUSPEND` y `RAFFLE_CANCEL` |
| 17 | Custodia de la semilla del sorteo (Backlog V17, E01) | En KMS, con clave propia y distinta de la de datos personales |

## Decisiones sobre los prototipos de Adrián

Adrián entregó el 13/12 seis paquetes de referencia (integración, T-22/D14, G31, G4 y
F3-2). Se reprodujeron en PostgreSQL 16.15 y 17.11. Sus documentos piden a Diego estas
decisiones:

| Paquete | Decisión |
|---|---|
| T-22 | La captura del saldo (`t22_capturar`) va en la base: el bloqueo de la fila y la lectura del saldo quedan juntos |
| T-22 | Las incidencias de L-04 se registran en una tabla, y la alerta sale de ella |
| Integración | La conciliación económica es condición del desembolso y se impone en el esquema (la brecha INT-1 de su paquete) |
| G4 | El origen de una retención lleva clave ajena real: tabla de hechos o una columna por tipo de origen |
| G4 | Que G5 dependa de que exista configuración del mercado es un defecto de V20, no una intención |
| G31 | `promo_discount_total` se deriva de las órdenes |
| G31 | Las guardas de comprador elegible, concentración y foto legal se extienden de `INSERT` a `UPDATE` |
| F3-2 | La posición de un re-sorteo es obligatoria, sin valor por defecto |
| F3-2 | Se retira `ux_redraw_raffle`: la unicidad pasa a ser de sorteo y posición |
| Todos | El orden de disparo se fija con una convención de nombres escrita en L3 |

Los nombres definitivos los pone Diego al escribir el SQL. Dos precisiones al llevarlas a
rev10: las dos de F3-2 quedan condicionadas a que Adrián registre el cambio de INV-24 y
RN-108.6, porque su Registro aprueba la dirección y pide no registrarla todavía; y la
convención de nombres del orden de disparo está por escribir (L3 V25 §1.1).

## Batería

La batería del esquema V20 se lleva a la próxima emisión con los dos arreglos de los
ayudantes y las 13 pruebas corregidas. Da 400 de 400 en PostgreSQL 16.15 y 17.11, y al
borrar objetos del esquema uno a uno detecta 141 de 744, frente a 121 de la emitida. No
cambia el esquema. En rev10 es `tests_v21.sql`.

## Lo que no se decide aquí

- **RN-150 y el representante legal.** Hoy el representante legal de un organizador
  persona jurídica puede comprar en el sorteo de su empresa. Es regla de negocio: se le
  preguntó a Adrián el 13/12.
- **El SQL.** Los prototipos de Adrián tocan zonas escritas a mano y no se copian
  ([regla](../../../../.claude/rules/zonas-sin-ia.md)). El SQL definitivo lo escribe Diego.
- **Lo que depende de terceros:** contador (cobro tardío y par de cuentas de T-22),
  abogado (dictamen) y adquirente (ACT-R6-03).

## Efecto

No cambia `docs/linea-base/` ni `src/`. Estas decisiones quedaron inscritas el mismo 13/12
en el paquete rev10 (PRD V26, L3 V25, Registro V28 §5.6, como DEC-2026-12-13), que es donde
pasan a ser canon de trabajo. rev10 recoge además lo que Adrián registró el 12/12: las once
medidas de la Fase 6, G4 reforzada y el tipo de cambio de los topes.
