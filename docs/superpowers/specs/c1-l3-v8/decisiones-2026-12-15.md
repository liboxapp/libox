---
title: Decisiones del 15 de diciembre — módulo en turno y dudas de forma del piloto
status: vigente
tags: [decisiones, modulo-en-turno, piloto, mercado, esquema, l3, delegacion]
updated: 2026-12-15
description: Diego pasa a su módulo 12 decisiones del piloto, precisa el punto 3 de la regla y delega las dudas técnicas de forma. Quedan anotadas las 11 que decidió el agente por esa delegación, las que pasan a otro módulo y las que son de Adrián.
---

# Decisiones del 15 de diciembre de 2026

Origen: cuatro instrucciones de Diego del 2026-12-15, dadas mientras se preparaba el módulo
en turno, «Mercado y configuración», según la [regla](../../../equipo/modulo-en-turno.md).
Los documentos que se citan (L3 V27, PRD V28 y esquema V20) son los del paquete rev12, que
vive fuera del repositorio. El detalle, las pruebas y los scripts que lo cotejan están en
`Cowork station/modulo-en-turno/piloto_MERC/`.

## Lo que decidió Diego

1. **Preparar los requisitos y las pruebas del piloto,** para escribir él su SQL. Son 45
   requisitos y una batería de 121 pruebas, ejecutada en PostgreSQL 16.15 y 17.11 sobre el
   esquema V20: 38 ya pasan, 73 quedan en rojo hasta que exista el SQL, 8 son de un turno
   posterior y 2 esperan una decisión de Adrián.
2. **Pasar a su módulo las decisiones del piloto que no cambian sus once tablas.** Son 12
   de las 18 abiertas: una a identidad, cinco a organizadores y riesgo, tres a sorteo, una a
   compra, una a ejecución y una a resolución. En el piloto quedan seis: cuatro de Adrián y
   dos del abogado. A Adrián se le avisó ese día, con permiso de Diego.
3. **Precisar el punto 3 de la regla:** se mira qué tablas cambia la respuesta, no de qué
   tema trata. Está en el documento de la regla.
4. **Delegar las dudas técnicas de forma.** Sus palabras: «no me preguntes, confio en tu
   criterio pero tenlo siempre anotado, la opcion mas recomendada es tuya siempre en cuando
   no sea algo critico y que afecte netamente el core del negocio». No alcanza a lo que es
   de negocio, que sigue siendo de Adrián.

## Decisiones de forma tomadas por delegación

Las tomó el agente el mismo día, con la opción que recomienda. Diego puede revocar
cualquiera; la batería dice en su cabecera en qué sitio se cambia cada una.

| Id | Qué quedó decidido | Por qué |
|---|---|---|
| DF-01 | Una segunda versión futura se rechaza con `ERR_MARKET_CONFIG_FUTURE_EXISTS` | Es el código del contrato: una regla, un código |
| DF-02 | El motivo de la retirada va en `withdrawal_reason`, con 20 caracteres como mínimo | Sigue a `withdrawn_at` y `withdrawn_by` y al mínimo del contrato |
| DF-03 | La versión vigente no se cierra sin sucesora: cadena sin huecos, `ERR_MARKET_CONFIG_GAP` | Un mercado sin versión vigente no puede publicar |
| DF-05 | `capability_catalog.layers` es un arreglo de texto no vacío con las tres capas admitidas | Es el «subconjunto» que pide la L3 |
| DF-06 | El catálogo rechaza los cinco códigos de las funciones no conmutables del PRD | El PRD da la lista cerrada; va literal en la guarda |
| DF-07 | Tabla `market_capabilities`; sin fila, apagada. Código de canal `PAYCHANNEL_PROVEEDOR_MEDIO` | La L3 dice que el interruptor de un canal es su capacidad |
| DF-10 | En un mercado abierto no se borra un plazo exigido: `ERR_MARKET_UNCONFIGURED` | Que el fallo aparezca cuanto antes, no al publicar |
| DF-12 | Las versiones retiradas no cuentan en el índice único, en la exclusión ni como futura | «Ninguna búsqueda la ve» |
| DF-13 | Una versión reabierta por una retirada puede volver a cerrarse | Si no, el mercado no podría cambiar más de configuración |
| DF-14 | Documento inválido al guardar: `ERR_MARKET_CONFIG_INVALID`, nombrando la clave | Cada prueba comprueba la causa del rechazo |
| DF-15 | Las piezas que leen tablas de un turno posterior se escriben en ese turno | Es el punto 3 de la regla |

## Lo que no se decidió

**Pasan a la lista de otro módulo, con una propuesta anotada:**

- **DF-04 · Identidad.** Qué es «sin suspender» en la guarda de quien aprueba una versión.
- **DF-08 · Documentos legales.** Cómo sabe `ck_lra_subject` que el requisito es de lanzamiento.
- **DF-09 · Organizadores.** La lista de afectados por una conmutación.

**Son de Adrián, y se le plantearon ese mismo día, con permiso de Diego:**

- **DF-06, la otra parte: decisión nueva MERC-20.** Qué superficies del PRD son la vía de una función no conmutable
  y no pueden entrar al catálogo. Toca derechos del usuario. La L3 pone como ejemplo de
  superficie conmutable la de la elección de devolución. Valor por defecto: no se dan de
  alta las de tickets, detalle de participación, límites y autoexclusión, saldo de
  reembolso, reclamo de premio y elección de devolución.
- **DF-11.** Qué pasa con un mercado abierto cuando vence su acreditación de lanzamiento.
  Se añadió a MERC-04, la decisión del piloto sobre el vencimiento de una acreditación ya usada.

## Efectos y límites

- **Objetos que el canon no nombraba:** la tabla `market_capabilities` y los códigos
  `ERR_MARKET_CONFIG_GAP` y `ERR_MARKET_CONFIG_INVALID`. Entran en la L3 con su siguiente
  versión. No se emite un paquete para escribirlos: hasta entonces constan aquí y en la
  batería.
- **Las pruebas en rojo no se han ejecutado contra una implementación,** porque no existe.
  Sí se comprobó que todas las sentencias se ejecutan.
- **No cambia** las zonas sin generación asistida, ni los congelamientos de `src/` y de
  `docs/linea-base/`: el SQL del módulo lo escribe Diego.
