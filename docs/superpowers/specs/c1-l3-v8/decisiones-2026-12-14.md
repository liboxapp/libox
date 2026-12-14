---
title: Decisiones de Diego del 14 de diciembre
status: aprobado
tags: [decisiones, rev10, rev11, censo, l3, esquema, contrato, medicion]
updated: 2026-12-14
description: Diego fija la meta del 90 %, contesta una a una 37 decisiones técnicas del censo de rev10, aprueba en bloque las otras 396 y pide emitir rev11, que las inscribe y mide 77,2 % por muestra y 71,0 % leída entera.
---

# Decisiones del 14 de diciembre de 2026

Origen: respuestas de Diego del 2026-12-14 al censo de rev10, la lectura completa del
paquete hecha el 13/12. El censo encontró 1.017 huecos en 745 asuntos; 433 eran decisiones
técnicas de Diego. Los documentos que se citan son los de los paquetes rev10 y rev11, que
viven fuera del repositorio. Sigue al [registro del 13/12](decisiones-2026-12-13.md) y
continúa en la [segunda tanda](decisiones-2026-12-14-b.md) del mismo día, que decide lo
técnico de la segunda lectura y cierra tres de los puntos que aquí quedan abiertos.

## Meta y proceso

1. **La meta es cerrar por encima del 90 %** la documentación medida. rev10 medía 70,8 %
   por muestra y un 63 % leída entera.
2. **Se envía a Adrián su lista del censo.** Son 171 asuntos de negocio. Se le avisa
   también de que rev10 sustituye a rev9 como base de trabajo. Hecho el 14/12, por
   documento y comentario en Outline.
3. **Los 433 asuntos técnicos se deciden en dos tandas.** Los que bloquean y los de
   confianza baja, uno a uno. El resto, por aprobación en bloque de la respuesta propuesta.
4. **rev11 se redacta por adelantado** con las respuestas propuestas, mientras Diego las
   revisa.
5. **Diego aprueba en bloque las 396 respuestas restantes y pide emitir rev11** y volver a
   medir.
6. **Con el resultado delante, pide dos cosas más:** avisar a Adrián de que rev11 sustituye
   a rev10 y volver a leer el canon entero para sacar lo técnico que queda. Las dos se
   hicieron ese día; el aviso, por comentario en Outline.

## Las 37 decisiones contestadas una a una

Diego aceptó la respuesta recomendada en 36 y eligió otra en una (DA-G5).

| Asunto | Tipo | Qué decide |
|---|---|---|
| DB-G8 · Códigos de los cuatro asientos nuevos (B5) | Contable | La L3 fija los requisitos de cada fila. Los códigos los asigna Diego con el contador |
| DB-G9 · Código de la cuenta de patrimonio (B8) | Contable | Se fija el requisito de la cuenta. El código lo asigna Diego con el contador |
| DA-G3 · Columnas de la cascada de la orden (G31) | Contable | Cascada completa por orden |
| DA-G4 · Fórmula C15 de la comisión con descuento | Contable | Redondeo hacia abajo. La orden que no cuadre se rechaza |
| DB-G2 · Asiento de cobertura LIBOX y titular (G21) | Contable | Cobertura de LIBOX al liquidar, contra ingresos de la plataforma. La cuenta la valida el contador |
| DB-G3 · Contrapartida de T-17 y concesión promocional (G26) | Contable | T-17 vuelve al medio original. La concesión promocional no lleva asiento. Las cuentas las valida el contador |
| DA-G62 · Transacciones de `guarantee_custody` tras la derogación | Contable | Tres transacciones nuevas para la custodia. El sentido lo valida el contador |
| DB-G37 · Contracargo ganado: reversión de T-13 | Contable | Reversión explícita de T-13 y estado nuevo del pago. Contador, adquirente y Adrián validan sus partes |
| DB-G76 · Pares de cuentas de T-14 | Contable | T-14 va siempre contra la cuenta de ajustes. Los pares los valida el contador |
| DB-G5 · Extracto bancario para conciliar contra banco | Esquema | Dos tablas propias para el extracto |
| DB-G12 · Participación gratuita en el pool sin orden | Esquema | Boleto sin orden, con tipo de entrada. El alcance y el inventario los decide Adrián |
| DA-G192 · Orden de un boleto de entrada gratuita | Esquema | Igual que DB-G12, con un solo nombre de tipo. Campaña gratuita solo en sorteos de régimen gratuito mientras Adrián no decida |
| DB-G6 · Tabla del registro de reclamaciones | Esquema | Tablas propias de solo inserción. Se unifica con DB-G13: mismos nombres y un solo correlativo |
| DB-G16 · Lista cerrada de documentos por etapa E1-E7 | Esquema | Se fija la forma técnica. El contenido lo siembra la lista del abogado |
| DB-G220 · Acciones de bloqueo y congelación | Esquema | Tabla de acciones de riesgo. Si `FROZEN` retiene el saldo lo decide Adrián |
| DB-G141 · Reparto de `JOINT_CAMPAIGN` | Esquema | Un campo con la parte de LIBOX en puntos básicos. La base la decide Adrián y el gasto, el contador |
| DB-G10 · Segunda firma del pago en registrables | Seguridad | Solicita `ADMIN_FINANCE` y firma un `ADMIN_SUPER` distinto |
| DA-G2 · Modelo de sesión aplicativa con revocación | Seguridad | Tabla propia de sesiones, comprobada en cada petición |
| DB-G47 · Suspensión de un `ADMIN_SUPER` sin cofirmante | Seguridad | Vía de suspensión de seguridad cuando no hay cofirmante. Cierra el pendiente de Diego del PRD |
| DB-G7 · Enums y contratos de DP-25 | Contrato | Cuatro macrozonas. La lista que ve el comprador la confirma Adrián |
| DB-G1 · Gate legal: `REGISTER` sin sujeto y diagnósticos | Contrato | Dos errores propios. El conjunto vacío solo significa ausencia válida |
| DB-G11 · Claves de `market_config` por causal de contracargo | Contrato | Lista por causal y medio de pago. Supone «rechaza por configuración ausente», pendiente de Adrián |
| DB-G15 · Códigos `ERR_SUBACQ_` y orden de comprobación | Contrato | Rigen los dieciséis códigos de la L3, en el orden propuesto. Se corrige el Backlog |
| DB-G13 · Rutas públicas sin sesión del libro de reclamaciones | Contrato | Dos rutas públicas sin sesión, con testigo de acceso. Se unifica con DB-G6 |
| DB-G110 · Paso `APPROVED` del pago | Contrato | `ADMIN_FINANCE` aprueba al ejecutar. En registrables, al dar la segunda firma el `ADMIN_SUPER` de DB-G10. «Pagado» se registra después |
| DB-G14 · Casos de aceptación B6 de T-22 | Operación | Los once casos entran en L3 §6.2 y en la batería. Depende de que Adrián entregue o confirme su texto |
| DB-G4 · Arranque circular de políticas STAFF y acceso interno | Operación | Las cinco políticas internas se ponen en vigor en la inicialización única de RN-253 |
| DA-G95 · Techo de US$250 con tres entornos | Operación | Presupuesto de referencia de unos US$170, sin entorno de desarrollo en la nube. Precios a confirmar al contratar |
| DA-G18 · Archivado en frío de auditoría a 24 meses | Operación | Cadena de auditoría única y archivado mensual en frío. Validez y plazos, del abogado |
| DB-G55 · Contacto telefónico intermediado | Operación | Adaptador de contacto enmascarado, apagado hasta contratar proveedor. El alcance lo decide Adrián |
| DB-G131 · Consola interna de recuperación | Operación | Seis operaciones de recuperación, con firma según riesgo |
| DA-G1 · Catálogo versionado de predicados de guarda | Algoritmo o formato | Guardas con la misma forma que las reglas de riesgo. Catálogo versionado de predicados |
| DA-G6 · Vectores de prueba completos del sorteo | Algoritmo o formato | Se completan las entradas. Las salidas las calcula Diego con dos implementaciones independientes |
| DA-G37 · Baliza secundaria en prueba y verificador | Algoritmo o formato | La ronda secundaria cae después del instante de respaldo. La prueba y el verificador la cubren |
| DB-G17 · Baliza secundaria: registro y verificación pública | Algoritmo o formato | La ejecución y la prueba registran qué baliza se usó. Aviso, no error, si la ronda primaria aparece después |
| DB-G194 · Fórmulas de exposición y liquidez | Algoritmo o formato | Exposición igual a obligaciones del escenario menos fondos del sorteo. Liquidez aparte. Las cuentas las valida el contador |
| DA-G5 · Lista de hallazgos del 02/12 | Otro | **Se le pide a Adrián la lista original.** Queda abierta hasta que la entregue |

## Las 396 aprobadas en bloque

Diego aprobó sin cambios la respuesta propuesta a los otros 396 asuntos. Con los 37
anteriores suman 433, repartidos así: Esquema 124, Operación 78, Seguridad 68, Algoritmo o
formato 55, Contrato 53, Contable 37 y Otro 18.

- **139 caen en zonas escritas a mano.** Se escriben como requisito, sin código
  ([regla](../../../../.claude/rules/zonas-sin-ia.md)).
- **75 dependen además de otro:** Adrián en 36, el abogado en 19, el contador en 18 y el
  adquirente en 9. La parte técnica queda decidida y la otra, marcada como pendiente.
- **Se aprueban con las unificaciones de la revisión de coherencia:** 49 choques entre
  respuestas, 16 con lo ya decidido y 31 duplicados. En el único caso incompatible, la
  convención de orden de los disparadores, rige DA-G14 sobre lo que decía DB-G15. El margen
  de la ronda de baliza se mide desde el sello de tiempo (DA-G36).

El texto de cada decisión está en el paquete rev11, con su identificador (`DA-G…` o
`DB-G…`) en el párrafo que la escribe. La lista completa, con pregunta, respuesta,
fundamento y alternativa, queda en el trabajo de rev11, fuera del repositorio.

## Lo que no se decide aquí

- **El negocio.** Los 171 asuntos de Adrián siguen sin respuesta. rev11 lleva 87 marcas
  `[PENDIENTE ADRIÁN]`; rev10 llevaba 42.
- **El SQL.** rev11 rotula 320 requisitos para el esquema y 37 para el contrato. Los
  escribe Diego a mano. El esquema, la batería y las refutaciones siguen siendo los de rev10.
- **Lo de terceros.** Hay 64 preguntas preparadas para el adquirente, el abogado, el
  contador y los socios. No se han enviado.
- **Lo que la emisión y la medición dejaron abierto:**
  - quién cofirma `DISPUTE_ADJUDICATE`: la L3 V26 exige esa firma para cerrar una
    controversia y el contrato deja al cofirmante pendiente;
  - la lista cerrada de incidencias de `SETTLED`, que se exige y no se enumera;
  - la arista de cancelación por imposibilidad tras la revocación;
  - el nombre de tres códigos de segunda firma y nueve claves que no entran en la política
    de firmas del contrato;
  - `ERR_AML_*` frente a `ERR_COMPLIANCE_SOURCE_*`;
  - INV-01 en L3 §3.9: rige la decisión del 14/12 (DA-G4 y DA-G78) y el esquema se ajusta
    a mano; consta como reserva en el Registro V29;
  - 12 correcciones de texto dudosas del censo.

## Efecto

No cambia `docs/linea-base/` ni `src/`. Estas decisiones quedaron inscritas el mismo 14/12
en el paquete rev11 (PRD V27, L3 V26, Matriz V15, L4 V8, contrato V21, Backlog V19 y
Registro V29 §5.6, como DEC-2026-12-14), que es donde pasan a ser canon de trabajo. rev11
pasó una revisión independiente antes de sellarse y su verificador no da fallos.

Medida con el método de siempre y muestras nuevas, rev11 da **77,2 %**; rev10 daba 70,8 %.
Reglas sin defecto, 51 de 60; decisiones resueltas, 211 de 282; pasos definidos, 137 de 191.
Solo las decisiones suben más que el margen de error. La meta del 90 % no se alcanza.

Ese mismo día se volvió a leer el canon entero, ya sobre rev11, con el método del censo de
rev10. Queda en un 71,0 %; rev10 quedaba en un 63,0 %. Los huecos bajan de 1.017 a 698: 292
son técnicos o de redacción, 269 de Adrián o mixtos y 137 de terceros. Las decisiones
técnicas sin resolver pasan de 525 a 235. Cerrar todo lo técnico llevaría la lectura completa
a un 80 %; con lo de Adrián, a un 93 %. Sin Adrián no se llega al 90 %.
