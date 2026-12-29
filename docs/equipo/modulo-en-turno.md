---
title: Módulo en turno
status: vigente
tags: [equipo, decisiones, modulos, backlog, proceso]
updated: 2026-12-29
description: Regla de trabajo de Diego y Adrián. Se decide y se trabaja el módulo que toca construir, no el porcentaje del canon; qué se decide antes de programar y qué se deja con valor por defecto y plazo.
---

# Módulo en turno

Instrucción de Diego del 2026-12-14. Sustituye a «cerrar el porcentaje del canon» como forma
de decidir qué se hace cada día. Rige en las sesiones de Diego, en Claude Code y en Codex,
desde que este documento está en `main`. Para lo que decide Adrián, los plazos y los valores
por defecto corren desde que él acepte la regla: su decisión de negocio prevalece.

## La regla

1. **Hay un módulo en turno, y solo uno.** El orden lo dan las claves foráneas obligatorias
   del esquema: un módulo entra en turno cuando ya están construidos los módulos de los que
   depende. Cambiar el orden es una decisión de Diego y Adrián, y se anota.
2. **Se decide lo del módulo en turno, y nada más.** Un hueco de otro módulo se anota en la
   lista de ese módulo y espera. No se abren rondas para «cerrar huecos del canon».
3. **Una decisión pertenece al primer módulo que la necesita para construirse.** La
   necesita el módulo cuyas tablas, o lo que su SQL impone, cambian con la respuesta: se
   mira qué cambia, no de qué tema trata. Si la pieza que la aplica lee tablas de varios
   módulos, se escribe en el turno del último de ellos, y a ese pertenece la decisión. Si
   trata de otro módulo, se anota también en la lista de ese otro: uno de cada tres huecos
   cruza. Una decisión que resulta no ser del módulo en turno pasa a la lista del suyo con
   el porqué anotado, y vuelve si hace falta al construir este.
4. **Cada decisión abierta lleva cuatro datos:** quién decide, si es reversible, un valor
   por defecto y un plazo.
5. **Plazos.** Cinco días hábiles para Diego y para Adrián desde que el módulo entra en
   turno. Quince días hábiles para un tercero.
6. **Decisión reversible con el plazo vencido:** rige el valor por defecto, se programa con
   él y se anota como pospuesta.
7. **Decisión no reversible:** se decide antes de programar lo que depende de ella. El
   silencio no la decide. Vencido el plazo, esa parte queda sin programar o apagada, salvo
   que su dueño acepte por escrito el valor por defecto. Ese valor nunca ejecuta el acto:
   deja la función apagada o conserva el derecho de quien lo tiene.
8. **El módulo se cierra** cuando ninguna decisión no reversible sigue abierta, las
   reversibles tienen decisión o valor por defecto registrado, el SQL del módulo pasa su
   batería en PostgreSQL 16 y 17, y cada decisión pospuesta tiene anotado si volvió como
   bloqueo. El SQL que queda fuera de las [zonas](../../.claude/rules/zonas-sin-ia.md)
   pueden escribirlo los agentes, y Diego lo lee antes de integrarlo
   ([decisión del 18/12](../superpowers/specs/c1-l3-v8/decisiones-2026-12-18.md)). El de las
   zonas lo redactan también los agentes desde el 19/12, pero un módulo con SQL de zona no
   se cierra hasta que se confirma
   ([decisión del 19/12](../superpowers/specs/c1-l3-v8/decisiones-2026-12-19.md)). Esa
   confirmación la delegó Diego el 24/12 en la sesión que coordina; integrar sigue siendo suyo
   ([decisión del 24/12](../superpowers/specs/c1-l3-v8/decisiones-2026-12-24.md)).
   Los valores de la configuración o de la siembra de un mercado se cierran aparte y no
   retrasan el cierre del SQL del módulo
   ([decisión del 17/12](../superpowers/specs/c1-l3-v8/decisiones-2026-12-17.md)).
9. **Qué se mide.** Las decisiones abiertas del módulo en turno y las pospuestas que
   vuelven como bloqueo. El porcentaje del canon puede seguir midiéndose en cada emisión,
   como referencia. Deja de ser la meta y nadie trabaja para moverlo.

## Qué es reversible

Una decisión **no es reversible** si su respuesta cambia al menos una de estas cinco cosas,
que no se rehacen cuando ya hay un caso real. En la duda, no reversible.

- **A. Dinero.** Qué se asienta, o a quién se le paga, se le devuelve o se le retiene
  dinero, y quién asume un coste.
- **B. Derechos y estados.** Si alguien conserva, pierde o cambia un derecho; o qué estados
  y salidas tiene un sorteo, una sala, una orden o una liquidación.
- **C. Sorteo.** Cómo se ejecuta y cómo se prueba.
- **D. Compromiso con terceros.** Lo que se promete, se pide consentir o se declara: bases,
  políticas publicadas, datos personales, autoridad, contratos.
- **E. Datos que no se recrean.** Qué se guarda para siempre o qué se borra.

Es **reversible** lo demás: cuánto, cuándo, quién de dentro lo hace, cómo se llama, cómo se
muestra, cada cuánto se revisa.

## Orden de los módulos

Sale del esquema V20 del paquete de trabajo: 158 tablas y 203 claves foráneas, sin ciclos.
Un módulo depende de otro si alguna de sus tablas lo referencia con una clave obligatoria.

| Turno | Módulo | Tablas | Depende de |
|---|---|---|---|
| 1 | Plataforma transversal | 11 | — |
| 1 | Mercado y configuración | 11 | — |
| 2 | Identidad y acceso | 20 | Mercado |
| 2 | Libro contable | 5 | Mercado |
| 3 | Documentos legales y consentimiento | 5 | Identidad, Mercado |
| 3 | Organizadores | 10 | Identidad, Mercado |
| 3 | Riesgo, prevención y protección del usuario | 12 | Identidad |
| 4 | Sorteo y premio | 12 | Mercado, Organizadores |
| 5 | Compra y boletos | 3 | Sorteo, Identidad, Documentos legales, Mercado |
| 5 | Liquidación | 2 | Organizadores, Sorteo |
| 5 | Bienes registrables | 10 | Sorteo, Identidad |
| 5 | Regímenes sin recaudación y promocional | 5 | Sorteo, Identidad, Organizadores, Mercado |
| 5 | Crecimiento, analítica y Club | 18 | Identidad, Organizadores, Mercado, Sorteo |
| 6 | Pagos y pasarela | 10 | Compra |
| 6 | Ejecución del sorteo | 4 | Sorteo, Compra, Identidad |
| 6 | Devoluciones y saldo a favor | 4 | Identidad, Compra, Sorteo |
| 7 | Entrega y resolución | 16 | Identidad, Sorteo, Ejecución, Organizadores |

Las claves dan un orden mínimo. No ven que los pagos necesitan el libro, ni sitúan las 25
tablas que no tienen ninguna clave. Frente al
[Backlog V3](../linea-base/LIBOX_BACKLOG_MVP_V3.md), el orden general coincide; la compra
depende de los documentos legales, que en V3 no tienen épica.

**Módulo en turno desde el 2026-12-15: Mercado y configuración.** Es el piloto. Su lista
nació con 19 decisiones: 15 de Adrián y 4 de terceros; 7 no reversibles. El recuento del
día está en la lista, no aquí.

## Qué hace cada sesión

- Al empezar, lee cuál es el módulo en turno y su lista de decisiones abiertas.
- Antes de construir un componente, mira en Outline el
  [relevo del frente de Adrián](https://liboxapp.getoutline.com/doc/libox-relevo-de-construccion-para-diego-y-su-agente-frente-de-adrian-v10-XU9Oj1MAOK):
  «Para la siguiente sesión» y, debajo, solo los cruces y los hallazgos que toquen ese
  componente. Informa y no manda: lo que pida a este frente se le presenta a Diego, que
  conserva la autoridad técnica y la integración. Lo decidió Diego el 2026-12-29, a pedido
  de Adrián.
- Trabaja esa lista: decide, o propone a quien decide, con el valor por defecto delante.
- Si encuentra un hueco de otro módulo, lo anota en la lista de ese módulo y sigue.
- No propone leer el canon entero, ni medirlo, ni emitir un paquete para subir la cifra.
- Al cerrar una decisión, anota la fecha y dónde consta: Registro de Adrián, comentario o PR.

El tablero de Outline sigue al día, como pide la regla de
[avance documental](avance-documental.md); su cabecera dice cuál es el módulo en turno.

## Cuándo se revisa

- **Pospuestas que vuelven.** Con 20 o más pospuestas de módulos ya construidos, si más del
  15 % volvió como bloqueo, las de ese tipo vuelven a decidirse antes de programar.
- **Acuerdo a ciegas.** Si dos lectores coinciden poco al decir qué es reversible (kappa por
  debajo de 0,40 sobre 30 huecos), la definición se reescribe antes de posponer nada.
- **Al cerrar el piloto** se decide si la regla sigue, con esos dos números delante.

## Lo que no cambia

Las zonas sin generación asistida, el congelamiento de `docs/linea-base/`, el código
reservado a Diego, la autoridad de Adrián sobre el negocio y la marca de lo legal hasta que lo ratifique el
abogado. La excepción del 19/12 alcanza solo al SQL de zona de los módulos, con la
confirmación de Diego módulo a módulo: no alcanza al código Go ni levanta el
congelamiento.

## Evidencia y estado

La regla se comprobó el 2026-12-14 sobre el censo de rev11, el esquema V20 y el Backlog V3:

- De los 403 huecos abiertos, 47 son de los módulos del turno 1 y 210 de los turnos 5 a 7.
- De 40 decisiones técnicas ya tomadas, sacadas al azar de 433, 7 bloqueaban programar su
  módulo y 33 podían esperar. La clasificación es de un solo lector.
- El 43 % de lo abierto no es reversible: a Adrián y a los terceros la regla les alivia menos.
- Al preparar las pruebas del piloto, el 2026-12-15, 12 de sus 18 decisiones abiertas
  resultaron no cambiar ninguna de sus once tablas: la lista se había armado por tema.
  Pasaron a la lista de su módulo, y el punto 3 dice desde entonces cómo se comprueba.

El informe, los scripts que lo rehacen y el estado vivo están fuera del repositorio, en
`Cowork station/modulo-en-turno/`: la lista del módulo en turno
(`piloto_MERC_decisiones.csv`), el contador de pospuestas (`pospuestos.csv`), las decisiones
pasadas a otro módulo (`reasignadas.csv`) y los 30 huecos para el etiquetado a ciegas. La
lista se publica también en Outline, que es lo único que alcanza el agente de Adrián; si
las dos discrepan, manda el archivo. Lo decidido el 2026-12-15 sobre el piloto consta en
[su registro](../superpowers/specs/c1-l3-v8/decisiones-2026-12-15.md).
