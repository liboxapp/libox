---
title: Decisiones del 16 y 17 de diciembre — preparación de los módulos, orden y cierre
status: vigente
tags: [decisiones, modulo-en-turno, modulos, orden, piloto, mercado, consolidacion]
updated: 2026-12-17
description: Diego prepara los dieciséis módulos restantes con una sesión por módulo, propone a Adrián un orden de construcción, sitúa cuatro piezas sin módulo y separa los valores de Perú del cierre del SQL.
---

# Decisiones del 16 y 17 de diciembre de 2026

Origen: instrucciones de Diego del 2026-12-16 y del 2026-12-17, dadas mientras se trabajaba con la
[regla «módulo en turno»](../../../equipo/modulo-en-turno.md). Continúa el
[registro del 15/12](decisiones-2026-12-15.md). Los documentos que se citan (L3 V27, PRD V28,
Backlog V20 y esquema V20) son los del paquete rev12, que vive fuera del repositorio. El detalle,
los scripts y los resultados están en `Cowork station/modulo-en-turno/`, también fuera.

## Decisiones de Diego

| Fecha | Qué decidió | Con qué palabras | Efecto |
|---|---|---|---|
| 16/12 | Preparar los dieciséis módulos que faltan a la vez, con una sesión por módulo | «Las dieciséis» | Cada sesión deja requisitos, batería y lista de decisiones de su módulo. Preparar no es poner en turno: el orden y los plazos no cambian |
| 16/12 | Las sesiones corren en Fable, con el esfuerzo fijado según la dificultad de cada módulo | «deberias haberlas puesto en fable y dependiendo de la dificultad ponerle el effort» | Se pasaron de Opus a Fable; el reparto del esfuerzo lo hizo el agente |
| 16/12 | Proponer a Adrián un orden de construcción | «Sí, publícalo» | Liquidación pasa detrás de Pagos y Ejecución; Crecimiento, Bienes registrables y Regímenes sin recaudación pasan al final. Riesgo sigue antes de la compra |
| 17/12 | Poner al día la batería del piloto con lo que decidió Adrián ese día | «Sí, ponla al día» | La batería de «Mercado y configuración» pasa de 121 a 131 pruebas, con 82 por escribir en 14 pasos |
| 17/12 | Consolidar lo que dejaron pendiente las sesiones | «ok consolida lo pendiente de las sesiones» | Cada asunto queda en un solo módulo y los requisitos sin dueño se reparten |
| 17/12 | Dónde van las cuatro piezas que no tenían módulo | «Sí, la acepto» | Segunda firma, en un bloque propio tras Identidad; punto único de transición, en Plataforma; compuerta de exposición, en un bloque propio tras Sorteo y premio; libro de reclamaciones, en Riesgo |
| 17/12 | Los valores de la configuración de Perú se cierran aparte del SQL | «ok, los valores de Perú se cierran aparte del SQL» | Los doce asuntos de ese tipo que llegaron a «Mercado y configuración» no retrasan el cierre de su SQL. Precisa el punto 8 de la regla |

## Resultado de la preparación

- **Dieciséis módulos preparados.** 777 requisitos y 2.260 pruebas, de ellas 1.385 por escribir.
  Las baterías salen como se espera sobre el esquema V20 en PostgreSQL 16 y 17.
- **Revisado solo por muestra.** Se cotejaron 48 pruebas contra su línea de la L3, sin encontrar
  ninguna mal leída. El resto del contenido y las dudas de forma que decidieron las sesiones
  están sin revisar.
- **Consolidación.** 240 asuntos, 231 abiertos y 140 de ellos no reversibles. En 19 las sesiones
  no coincidían en el destino y se asignaron a mano. De 68 requisitos de la L3 sin dueño,
  9 no eran requisitos y 21 son del contrato.
- **Módulo en turno.** Con el SQL de «Mercado y configuración» quedan tres decisiones abiertas;
  las dos no reversibles son del abogado.

## Decisiones de Adrián del 17/12 sobre el módulo en turno

Adrián decidió por comentario cuatro decisiones del módulo: las superficies que no se apagan
por decisión comercial (MERC-20), el efecto solo hacia delante del vencimiento de la acreditación
(MERC-04), la suspensión proporcional por defecto técnico (MERC-05) y la separación entre
configurar y habilitar comercialmente (MERC-12). Mantiene diferida MERC-10, sin valor por defecto.

MERC-12 no se ha aplicado a las pruebas. El texto transmitido habla del proveedor de pagos y las
fuentes que pide armonizar (L3:1009, PRD:2553 e INV-51) hablan del proveedor de identidad. Se le
preguntó el 17/12.

## Efectos y límites

- **El orden vigente no cambia todavía.** La regla dice que el orden lo deciden Diego y Adrián.
  El orden propuesto y los dos bloques nuevos rigen cuando Adrián los acepte.
- **El SQL lo sigue escribiendo Diego a mano.** Ninguna sesión escribió SQL de módulo ni envió
  nada a nadie.
- **rev12 sigue fija.** Lo decidido estos dos días se anota para la emisión siguiente.
- `src/` y `docs/linea-base/` siguen congelados.

## Lo que sigue abierto

| Qué | De quién |
|---|---|
| Escribir el SQL de «Mercado y configuración»: 14 pasos, 82 pruebas | Diego |
| Aceptar el orden de construcción y el sitio de las cuatro piezas | Adrián |
| Decir si MERC-12 vale para el proveedor de identidad | Adrián |
| Las dos decisiones no reversibles del módulo en turno (MERC-17 y MERC-18) | Abogado |
| Revisar el contenido de las baterías más allá de la muestra | Diego y el agente |
