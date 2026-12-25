---
title: Decisiones del 24 de diciembre — Diego delega la confirmación del SQL de zona de los 18 módulos
status: vigente
tags: [decisiones, modulo-en-turno, sql, zonas, esquema, verificacion]
updated: 2026-12-25
description: Diego delega en la sesión que coordina la confirmación del SQL de zona que se había reservado el 19/12, con Opus 5.6 como segunda opinión. Registra el criterio, los 18 veredictos, las reglas que quedan sin confirmar y lo que sigue siendo suyo.
---

# Decisiones del 24 de diciembre de 2026

Origen: instrucciones de Diego del 2026-12-24 por la noche, con los 18 módulos ya escritos y medidos.
Continúa el [registro del 19/12](decisiones-2026-12-19.md). El SQL, las baterías y los resultados están
fuera del repositorio, en `Cowork station/modulo-en-turno/`; lo de esta decisión, en su carpeta
`cierre_delegado_2026-12-24/`.

## De dónde viene

El 19/12 Diego liberó el SQL de zona con una condición: un módulo no cuenta como cerrado hasta que él
lo confirma. Las sesiones de módulo lo escribieron en cinco oleadas. El 23/12 decidió además que un
módulo que no converge se cierra con lista («Cierra con lista»). El 24/12 a las 21:30 los 18 estaban
escritos y medidos sobre una misma composición:

- 6.895 de 6.928 pruebas, iguales en PostgreSQL 16 y 17, y la batería general, 400 de 400.
- Las 33 que no pasaban esperaban a Adrián, al contador, al abogado o a otro módulo.
- Confirmados, ninguno.

## Decisiones de Diego

| Qué decidió | Con qué palabras | Efecto |
|---|---|---|
| Delegar la confirmación | «A estas alturas tu puedes tomar las decisiones de 0 a 18 nuevos modulos y cerrarlos. Puedes usar de nuevo fable como orchestrator y opus 5.6 como el que hace el trabajo y analiza tambien como una segunda opinion. Existe una regla pero ya no es necesaria te di las bases y criterios suficientes» | La condición 4 del 19/12 la cumple la sesión que coordina. Opus 5.6 ejecuta y da la segunda opinión |
| Aprobar cómo se haría | «Procede», al encargo reescrito que se le presentó | El criterio se escribe antes de mirar resultados y se aplica igual a los 18 |

El encargo que aprobó pedía que cada cierre descansara en evidencia que no dependiera de quien
escribió el SQL: seis lecturas nuevas por flujo, un recorrido de extremo a extremo, las decisiones
técnicas tomadas con su razón, y un veredicto por módulo con las huellas de lo confirmado.

## Qué cambia y qué no

- **Cambia** quién confirma el SQL de zona de un módulo: la sesión que coordina, por delegación.
- **Nada entra al repositorio sin Diego.** Confirmar es decir qué archivos, por su huella, son el SQL
  que se integrará. No es integrarlos.
- **No alcanza al código Go,** que no existe, ni levanta los congelamientos de `src/` y de
  `docs/linea-base/`. No reactiva la revisión humana obligatoria.
- **Lo de negocio sigue siendo de Adrián; los asientos, del contador; lo legal, del abogado.** Sale
  como pregunta corta, con recomendación. No se ha enviado nada a nadie.
- **Lo que Diego no liberó el 19/12 sigue sin escribirse:** el procedimiento único de transición y
  la compuerta de exposición.

## El criterio

Se escribió a las 21:46, antes de lanzar ninguna lectura (`CRITERIO_DE_CIERRE.md`). En corto:

- Solo cuenta lo ejecutado: un hallazgo vale si su sonda da lo que dice, en PostgreSQL 17; un crítico,
  además en 16.
- **Crítico:** una sola cuenta, sin que otra persona, otra firma o un hecho exterior lo impidan, saca
  dinero, anula o altera un sorteo celebrado, cobra un premio sin derecho, o deja sin rastro quién lo
  hizo. Un crítico reproducido impide confirmar y vuelve a su sesión.
- **Alto:** lo mismo con una segunda condición real, un camino normal sin salida, o una regla que la
  L3 pide y nadie impone. Se confirma con su riesgo, su dueño y qué lo cierra por escrito.
- Dentro de un módulo confirmado puede quedar una regla sin confirmar, con su archivo.

## Qué se hizo

1. **Seis lecturas por flujo,** de lectores que no habían visto el SQL: 48 hallazgos con sonda. Las
   48 se ejecutaron y se reprodujeron.
2. **Un recorrido de extremo a extremo** de un sorteo con dinero, sin apartar ninguna guarda: 208
   pasos y 60 invariantes en cuatro recorridos, iguales en 16 y 17.
3. **Cuatro críticos reproducidos.** Tres volvieron a su sesión y se cerraron esa noche; el cuarto no
   lo puede cerrar el SQL.
4. **Tres lectores más** repasaron con el criterio lo que cada guía ya tenía abierto: ningún crítico
   propio, y 30 candidatos antiguos graduados uno a uno.
5. **Un revisor independiente por cada corrección,** que leyó solo la diferencia.

| Crítico | Módulo | Cómo quedó |
|---|---|---|
| Una sola persona declara inelegible al ganador y autoriza el re-sorteo o la cancelación | Entrega y resolución | Cerrado: decide Cumplimiento y autoriza Legal, que es otra persona (DL-15) |
| Un cargo T-14 firmado por dos se revierte sin firma, y el neto que se paga sube | Segunda firma | Cerrado: la reversión pide su propia firma (DL-16) |
| Quien paga levanta la retención, o resuelve la incidencia, que le impedía pagar | Liquidación | Cerrado: libera el subrol de su clase, y quien libera o resuelve no paga (DL-17) |
| La base admite cualquier valor de baliza: quien escribe la ejecución elige al ganador | Ejecución | Sin confirmar. Lo comprueban el ejecutor y el verificador, en Go (L3:4704) |

## Los veredictos

Sobre la composición congelada con las tres correcciones (`comun/esquema_tanda10.sql`, huella
`8a8e79c7e062b6f3`; 336 archivos, cada uno con su huella en `MANIFIESTO.tsv`). Los 18 módulos cruzan
sin perder ninguna prueba en PostgreSQL 16 y 17: 7.004 de 7.037, y la batería general, 400 de 400. Las
33 que no pasan son las de antes y cada una tiene dueño.

| Módulo | Veredicto | Pruebas | Reglas sin confirmar |
|---|---|---|---|
| Plataforma transversal | Confirmado con lista | 364 de 367 | — |
| Mercado y configuración | Confirmado con lista | 302 de 304 | — |
| Identidad y acceso | Confirmado con lista | 485 de 487 | — |
| Libro contable | Confirmado con lista | 193 de 199 | — |
| Documentos legales | Confirmado | 381 de 382 | — |
| Organizadores | Confirmado con lista | 493 de 494 | — |
| Riesgo | Confirmado con lista | 415 de 415 | — |
| Sorteo y premio | Confirmado con lista | 702 de 705 | — |
| Compra y boletos | Confirmado con lista | 309 de 311 | — |
| Liquidación | Confirmado con lista | 498 de 506 | 1 |
| Bienes registrables | Confirmado con lista | 312 de 312 | — |
| Regímenes | Confirmado con lista | 350 de 350 | — |
| Crecimiento | Confirmado con lista | 188 de 189 | — |
| Pagos y pasarela | Confirmado con lista | 413 de 414 | — |
| Ejecución del sorteo | Confirmado con lista | 278 de 278 | 3 |
| Devoluciones y saldo | Confirmado con lista | 370 de 370 | — |
| Entrega y resolución | Confirmado con lista | 645 de 647 | 2 |
| Segunda firma | Confirmado con lista | 306 de 307 | — |

«Con lista» quiere decir que quedan altos o medios abiertos, cada uno con su riesgo, su dueño y qué lo
cierra (`VEREDICTOS.md` y `listas/`). Son 54 filas de abiertos graves entre los 18; algunas se
repiten en dos módulos, porque el dueño es doble.

## Lo que queda sin confirmar

Seis reglas, en tres módulos. Sus archivos entran con el resto, pero esas reglas no se dan por buenas:

- **Ejecución, tres.** El valor de la baliza, que la base no puede comprobar. El paso a la baliza
  secundaria y la cancelación por plazo, que no piden que conste el fallo de las dos: quien tiene la
  semilla espera y elige. Y el sobre de la semilla, que se sustituye con la ronda ya salida. Las tres
  se cierran con el ejecutor y el verificador (DL-21).
- **Entrega y resolución, dos.** La cancelación por plazo de baliza, que es la de Ejecución. Y el
  efecto de retirar el consentimiento con un re-sorteo en curso, que espera al abogado.
- **Liquidación, una.** Quien resuelve una incidencia de todo el mercado antes de nacer una
  liquidación la paga solo. Se dejó a propósito y espera una decisión.

## Decisiones tomadas por delegación

Veinticuatro, de DL-01 a DL-24, cada una con su razón, lo que cuesta si es errónea y cómo se revoca
(`DECISIONES_TECNICAS.md`). Tres cambiaron SQL esa noche, las de los críticos. Las demás quedan como
primer trabajo de su módulo al empezar el desarrollo. Lo que no es técnico salió como pregunta:
diez para Adrián, nueve para el contador y dos para el abogado (`PREGUNTAS_PARA_TERCEROS.md`).

## La regla del repositorio

`.claude/rules/zonas-sin-ia.md` no recoge esta delegación ni la excepción del 19/12: los agentes no
pueden editar `.claude/rules/`. Rige este registro, que es posterior y lleva las palabras de Diego. El
párrafo propuesto, para pegarlo detrás del que proponía el [registro del 19/12](decisiones-2026-12-19.md):

```markdown
## Confirmación delegada · instrucción de Diego del 2026-12-24

La confirmación por módulo del SQL de zona, que Diego se reservó el 2026-12-19, la hace la sesión que
coordina, con un segundo modelo como opinión independiente. Condiciones:

- El criterio de cierre se escribe antes de mirar resultados y se aplica igual a todos los módulos.
- Un crítico reproducido impide confirmar. Un alto se confirma con su riesgo, su dueño y qué lo cierra.
- Lo de negocio, lo contable y lo legal no se decide: sale como pregunta.
- Nada entra al repositorio sin Diego, y no se escribe lo que él no ha liberado.

No alcanza al código Go ni levanta los congelamientos de src/ y docs/linea-base/.
```

## Límites

- Este registro no integra nada: el SQL sigue fuera del repositorio.
- El SQL, las pruebas, las lecturas y la graduación son de agentes. Lo que vale de cada lectura es que
  no vio el razonamiento del autor y que cada cosa que dice se ejecutó.
- **Confirmado no es operable.** La aplicación no puede usar casi nada: `libox_app` no inserta en 17
  de las 20 tablas del camino de un sorteo, y todas las aristas de las máquinas de estados nacen
  apagadas. Falta lo que Diego no liberó.
- Las baterías corren con un rol que lo puede todo. La mutación, las sondas y los husos, solo en
  PostgreSQL 17.

## Lo que sigue abierto

- **De Diego:** integrar el SQL y este registro; el párrafo de la regla; el procedimiento único de
  transición y la compuerta de exposición; el ejecutor y el verificador del sorteo, en Go; ASS-001.
- **De Adrián, del contador y del abogado:** las 21 preguntas, sin enviar. Doce de las 33 pruebas que
  no pasan esperan a Adrián.
- **De cada módulo, al empezar el desarrollo:** su lista.
