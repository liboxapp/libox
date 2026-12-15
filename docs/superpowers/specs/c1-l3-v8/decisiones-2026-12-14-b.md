---
title: Decisiones de Diego del 14 de diciembre, segunda tanda
status: aprobado
tags: [decisiones, rev11, rev12, censo, l3, esquema, contrato, medicion]
updated: 2026-12-14
description: Diego contesta una a una 29 decisiones técnicas de la segunda lectura completa del canon, hecha sobre rev11, y aprueba en bloque las otras 182. rev12 las inscribe y mide 76,5 % por muestra: quita bloqueos y no sube la cifra.
---

# Decisiones del 14 de diciembre de 2026, segunda tanda

Origen: respuestas de Diego del 2026-12-14 a la segunda lectura completa del canon, hecha ese
día sobre rev11. Encontró 698 huecos en 485 asuntos; 211 eran decisiones técnicas de Diego y
38, correcciones de texto. Los documentos que se citan son los de los paquetes rev11 y rev12,
que viven fuera del repositorio. Sigue al
[registro de la primera tanda](decisiones-2026-12-14.md).

## Proceso

1. **Los 211 asuntos se deciden en dos tandas,** como los del censo de rev10. Uno a uno, los
   que bloquean, los de confianza baja y los que cambian una decisión de la primera tanda.
   El resto, por aprobación en bloque de la respuesta propuesta.
2. **Diego contesta 29 uno a uno.** Acepta la respuesta recomendada en 27 y elige otra en
   dos: D2-G187 y D2-G49.
3. **Diego aprueba en bloque las otras 182** y con eso se redacta y se emite rev12.
4. **Con la medición delante, Diego autoriza enviar a Adrián** sus asuntos nuevos de la
   segunda lectura y el aviso de que rev12 sustituye a rev11. Hecho ese día, por documento
   y comentario en Outline: 64 de los 66 asuntos, con las citas sobre rev12 y cada pregunta
   cotejada antes con rev12.

## Las 29 decisiones contestadas una a una

| Asunto | Tipo | Qué decide |
|---|---|---|
| D2-G1 · Códigos de los asientos nuevos | Contable | Se siembran T-23 a T-31, uno por asiento. Cuentas y sentido los valida el contador |
| D2-G4 · Cuadre de la liquidación con neto negativo | Contable | La liquidación gana dos columnas: lo retenido de verdad y el faltante. `chargeback_reserve` sigue siendo el objetivo, con su fórmula |
| D2-G105 · Momento del asiento del saldo en la compra | Contable | El saldo a favor se descuenta y se asienta con T-11 al crear la orden. T-01 cubre solo el dinero. Cambian DA-G75 y DA-G76 |
| D2-G115 · Firma de la función de asiento | Contable | La función de asiento es la única vía de escritura del libro, para todo asiento. Amplía DB-G188 |
| D2-G118 · Fórmula de disponibilidad libre L-04 | Contable | Efectivo conciliado menos obligaciones del libro menos compromisos fuera del libro. Sustituye la liquidez de DB-G194. Las cuentas las valida el contador |
| D2-G168 · Adquisición sustitutiva sin recaudación | Contable | Se financia solo con garantía en custodia, con T-31 y tope en lo cubierto |
| D2-G5 · Importe reclamado por pago para la retención | Esquema | La retención gana una columna por tipo de origen, con exactamente una rellena, y el importe reclamado. Una sola retención viva por pago |
| D2-G6 · Cancelación por imposibilidad tras revocar | Esquema | Arista nueva de la sala, declarada por `ADMIN_LEGAL_COMPLIANCE` y cofirmada por `ADMIN_FINANCE` con código propio |
| D2-G19 · Clave de la ventana de contracargo | Esquema | La ventana suma el proveedor a su clave. Cambia DB-G11 |
| D2-G40 · `PROMOTIONAL` habilitable por organizador | Esquema | La capacidad existe también en la capa del organizador. Amplía DB-G30 |
| D2-G49 · Clase de plazo `SETTLEMENT_HOLD` | Esquema | **Se conserva** como fuente única de la ventana extendida y se retira `deadlines.chargeback_reserve_days`. Cambia DB-G112. Queda pendiente su choque con RN-103 |
| D2-G60 · Alcance del índice único de subroles | Esquema | La unicidad rige solo entre asignaciones pendientes y activas. Cambia DB-G137 |
| D2-G138 · Estructura del lote de saldo | Esquema | Tabla propia de lotes de saldo y tabla de reparto de cada consumo. Sin lotes promocionales |
| D2-G145 · Fuente de los tramos AML | Esquema | Rigen desde `aml.tiers` de la configuración versionada. Se retira la tabla `aml_thresholds`. Cambian DB-G26 y DB-G66 |
| D2-G8 · Catálogo de códigos de firma | Seguridad | T-08 deja de marcar segunda firma: la exige solo el pago en registrables, por `PAYOUT_PC`. Cambia la redacción de DB-G108 y DA-G99 |
| D2-G22 · Autoridades de sellado de tiempo | Seguridad | DigiCert como principal y Sectigo como respaldo, por confirmar contra su documentación antes de cerrar el motor |
| D2-G25 · Quién carga la configuración del mercado | Seguridad | Solo `ADMIN_LEGAL_COMPLIANCE`, antes y después de abrir. Cambia DB-G227 |
| D2-G83 · Acceso a la línea de tiempo por traza | Seguridad | La ven los cinco subroles de DA-G144 y `SUPPORT_SUPERVISOR`. `SUPPORT_L1` no |
| D2-G187 · Firma de la imposibilidad de adquirir | Seguridad | **Se mantienen los dos códigos,** `SUBACQ_IMPOSSIBLE` y `ROOM_CANCEL_NO_DELIVERY`, en orden. La cancelación llega con la segunda firma; entre una y otra queda una alarma abierta |
| D2-G2 · Régimen sin recaudación | Contrato | Se construye y se lanza apagado por capacidad. Cuándo se enciende lo decide Adrián |
| D2-G30 · Evidencia e historial del organizador | Contrato | Van dentro del detalle del sorteo. Qué cifras se publican lo decide Adrián |
| D2-G147 · Compra sin declaración de fondos | Contrato | Responde 428 con `ERR_COMPLIANCE_SOURCE_*`. Se retiran los 409 `ERR_AML_*`. Cambia DB-G123 |
| D2-G23 · Servicio de registros de aplicación | Operación | Grafana Cloud Logs, por confirmar la retención de 30 días al contratar |
| D2-G81 · Auditoría de INC-10 | Operación | Control semestral firmado por `ADMIN_LEGAL_COMPLIANCE` y revisado por el auditor externo. Política y periodicidad las confirma Adrián |
| D2-G82 · Tablas de la línea de tiempo | Operación | La traza une las doce tablas del núcleo y las que tengan identificador de traza, sin contenido sensible. Cambia DA-G144 |
| D2-G157 · Entorno del ensayo general | Operación | En producción y en modo real, antes de abrir el acceso público, con registro limitado al equipo. El momento lo fija Adrián y el encaje legal, el abogado |
| D2-G9 · Catálogo de predicados de guarda | Algoritmo o formato | Catálogo cerrado de unos 45 predicados. El inventario de las 101 claves va como anexo de la L3 |
| D2-G129 · Unidad del plazo de contracargo | Algoritmo o formato | Admite días calendario o hábiles. Corrige DB-G107 |
| D2-G3 · Quién escribe el verificador independiente | Otro | Diego escribe la ejecución. El verificador lo escribe a mano la segunda persona de desarrollo al incorporarse. Sustituye lo dicho en DA-G6 |

## Las 182 aprobadas en bloque

Diego aprobó sin cambios la respuesta propuesta a los otros 182 asuntos. Con los 29
anteriores suman 211, repartidos así: Esquema 70, Operación 41, Contrato 33, Seguridad 22,
Algoritmo o formato 21, Contable 15 y Otro 9.

- **71 son decisiones nuevas, 125 afinan una decisión de la primera tanda** y en 15 rige lo
  ya decidido.
- **73 caen en zonas escritas a mano.** Se escriben como requisito, sin código
  ([regla](../../../../.claude/rules/zonas-sin-ia.md)).
- **63 dependen además de otro,** algunos de dos: Adrián en 29, el abogado en 15, el
  contador en 12 y el adquirente en 10. La parte técnica queda decidida y la otra, marcada
  como pendiente.
- **Se aprueban con las unificaciones de la revisión de coherencia:** 26 choques entre
  respuestas, 24 con decisiones de la primera tanda y 16 duplicados. Los 15 choques que
  pedían cambiar una decisión se preguntaron uno a uno.

El texto de cada decisión está en el paquete rev12, con su identificador (`D2-G…`) en el
párrafo que la escribe. La lista completa, con pregunta, respuesta, fundamento y
alternativa, queda en el trabajo de rev12, fuera del repositorio.

## Lo que no se decide aquí

- **El negocio.** En la segunda lectura, lo de Adrián son 162 asuntos: 96 ya estaban en su
  lista y 66 son nuevos. De los nuevos se le enviaron 64: uno lo cierra rev12 y otro lo
  contestó él ese día. rev12 lleva 127 marcas `[PENDIENTE ADRIÁN]`; rev11 llevaba 87.
- **Lo que Adrián contestó el 14/12 y rev12 no recoge:**
  - entregó la lista de los hallazgos del 02/12, que la primera tanda le pedía (DA-G5), y
    propone cerrar US-190 confirmando dos de sus ocho bloques, descartando una medición ya
    retirada y dejando el resto como no contrastado. Lo decide Diego;
  - su agente publicó una propuesta para los seis asuntos que bloqueaban en la medición de
    rev11. Tres son los que bloquean en la de rev12. Son propuestas: falta su decisión.
- **El SQL.** rev12 rotula 469 requisitos para el esquema y 68 para el contrato. Los escribe
  Diego a mano. El esquema, la batería y las refutaciones siguen siendo los de rev10.
- **Lo de terceros.** Hay 74 preguntas preparadas, 24 de ellas nuevas. No se han enviado.
- **Lo que la emisión dejó abierto para Diego:**
  - siete marcas `[PENDIENTE DIEGO]` en la L3 V27: qué garantiza el disparador entre las
    dos firmas de la imposibilidad (consecuencia de D2-G187), el contenido firmado de tres
    códigos de firma, la familia y la severidad de dos alarmas, y si el verificador de
    línea de comandos exige una tercera persona;
  - el choque de `SETTLEMENT_HOLD` con el plazo universal de RN-103 (D2-G49);
  - el inventario de las 101 claves de guarda (D2-G9): la L3 V27 fija el catálogo y la
    regla para clasificarlas, y no trae el anexo;
  - unas 35 dudas menores de la consolidación y de la revisión independiente.

## Efecto

No cambia `docs/linea-base/` ni `src/`. Estas decisiones quedaron inscritas el mismo 14/12
en el paquete rev12 (PRD V28, L3 V27, Matriz V16, Guía de Extensión V6, L4 V9, contrato
V22, Backlog V20 y Registro V30 §5.6, como DEC-2026-12-14-B), que sustituye a rev11 como
canon de trabajo. La revisión independiente previa al sellado encontró un bloqueante, tres
hallazgos importantes y seis menores: se corrigieron, y el verificador no da fallos.

Medida con el método de siempre y muestras nuevas, rev12 da **76,5 %**; rev11 daba 77,2 %.
Reglas sin defecto, 51 de 60; decisiones resueltas, 226 de 295; pasos definidos, 125 de 184.
La diferencia es menor que el margen de error: la cifra no sube. Sí bajan los bloqueos: las
20 historias de la muestra quedan sin ninguno (eran 18) y los simulacros completos pasan de
7 a 10 de 12. Los tres pasos que aún bloquean son de Adrián.

Dos rondas técnicas seguidas dejan la muestra entre un 76 % y un 77 %. Lo que queda por
encima del margen de error es lo de Adrián y lo de terceros: otra ronda solo técnica no
acerca la meta del 90 %. rev12 no se ha leído entera; la lectura completa sigue siendo la
de rev11, un 71,0 %.
