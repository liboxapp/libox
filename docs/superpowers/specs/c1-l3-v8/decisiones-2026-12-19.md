---
title: Decisiones del 19 de diciembre — objetivo del 90 % por módulo y SQL de zona con confirmación
status: vigente
tags: [decisiones, modulo-en-turno, sql, zonas, esquema, verificacion]
updated: 2026-12-19
description: Diego fija como objetivo que cada módulo llegue al 100 %, o como mínimo al 90 %, de su batería antes de empezar el desarrollo, y amplía la excepción de las zonas. Los agentes redactan el SQL de zona de los módulos y él confirma cada módulo. Abre además la segunda firma como módulo propio.
---

# Decisiones del 19 de diciembre de 2026

Origen: instrucciones de Diego del 2026-12-19, dadas mientras se trabajaba con la
[regla «módulo en turno»](../../../equipo/modulo-en-turno.md). Continúa el
[registro del 18/12](decisiones-2026-12-18.md). El SQL, las baterías y los resultados están fuera del
repositorio, en `Cowork station/modulo-en-turno/`. El registro literal de las dos preguntas, con el
texto de cada opción que Diego vio, está en su archivo `decisiones_2026-12-19_zonas.md`.

## De dónde viene

La noche del 18 al 19/12 se verificó el SQL ya escrito de Riesgo con métodos que no dependen de
quien lo escribió. El módulo tenía sus 129 pruebas pendientes en verde. Aun así salieron una
regresión frente al esquema V20, un camino para levantar un congelamiento sin la segunda firma y
seis carreras con dos sesiones. Que la batería pase no basta para dar un módulo por cerrado.

Por la mañana Diego fijó el objetivo, y se midió contra el último cruce de las diecisiete baterías
antes de preguntarle nada:

- Al 90 % o más estaban 2 módulos de 17: Riesgo y Mercado y configuración.
- Para que llegaran los 17 faltaban 748 pruebas.
- De las 871 que quedaban sin pasar, 860 eran de zona y 11 esperaban a un paso de zona.

Sin SQL de zona, ningún módulo más llegaba al 90 %.

## Decisiones de Diego

| Qué decidió | Con qué palabras | Efecto |
|---|---|---|
| El objetivo de los módulos | «El ibjetivo que tienes es ir avanzando y cerrando modulos hasta que queden 100% de porcentaje o con un minimo de 90% para empezar el desarrollo de la plataforma» | Cada módulo llega al 100 % de su batería, o como mínimo al 90 %, antes de empezar el desarrollo |
| Los agentes redactan el SQL de zona y él lo confirma | «Escríbelas tú, yo confirmo», a la pregunta «¿Quién escribe el SQL de las zonas?» | Amplía la excepción del 13/10 a todo el SQL de zona de los módulos |
| Lo escriben las sesiones de módulo, por oleadas | «Por oleadas, con sesiones», a la pregunta «Si me liberas zonas, ¿cómo las escribo?» | Se escribe en el orden de dependencias, y quien escribe no verifica |
| Registrar la decisión en el repositorio | «Sí, ábrelo» | Este documento |
| Abrir la segunda firma como módulo propio | «Sí, ábrelo», a la pregunta «¿Abro la segunda firma como módulo propio al cerrar la primera oleada?» | Es el módulo 18, con su sesión y su batería. Su SQL es de zona entero |

Las otras opciones que tuvo delante eran conservar a mano el Libro contable y el motor de sorteo, o
conservar todas las zonas.

## Condiciones

Son las de la opción que eligió. Valen para todo el SQL de zona que redacte un agente.

1. Se redacta módulo a módulo y en el orden de dependencias: Plataforma e Identidad, después el
   Libro contable, después el resto.
2. Quien escribe no verifica. Redactan las sesiones de módulo; verifica e integra la sesión que
   coordina.
3. Antes de llegar a Diego, cada módulo pasa su batería en PostgreSQL 16 y 17, la mutación del
   esquema, carreras con dos sesiones para cada regla de concurrencia y un revisor independiente
   cuyas sondas se ejecutan.
4. Un módulo no cuenta como cerrado hasta que Diego lo confirma. Las cifras separan lo que pasa de
   lo que está confirmado.
5. Nada entra al repositorio sin él.

## Qué cambia y qué no

- **Cambia** quién redacta el SQL de zona de los módulos: los agentes. Hasta el 18/12 lo escribía
  Diego a mano.
- **Las zonas siguen siendo zonas.** Su SQL se cuenta aparte, se verifica más que el resto y lo
  confirma Diego módulo a módulo. El SQL de zona que redacta un agente deja de ser insumo no
  integrable solo para el módulo que Diego haya confirmado.
- **No alcanza a ningún otro lenguaje.** El código Go de las zonas lo sigue escribiendo su dueño
  humano, y `src/` sigue congelado.
- **No se edita `docs/linea-base/`.** El SQL es el del esquema candidato, fuera del repositorio.
- **No reactiva la revisión humana obligatoria,** suspendida el 29/09. La confirmación por módulo es
  una condición de esta excepción.
- **Lo de negocio sigue siendo de Adrián y lo legal, del abogado.** Donde un paso de zona depende
  de una decisión abierta, se redacta con el valor por defecto registrado, o no se redacta, y se
  dice.

## La regla del repositorio

`.claude/rules/zonas-sin-ia.md` todavía no recoge esta excepción: los agentes no pueden editar
`.claude/rules/`. Hasta que Diego añada el párrafo, la regla dice que las zonas se escriben a mano
y este registro dice que su SQL lo redactan los agentes con su confirmación. Rige este registro,
que es posterior y lleva sus palabras. El párrafo propuesto, para pegarlo después de la excepción
del 13/10:

```markdown
## Excepción ampliada · instrucción de Diego del 2026-12-19

Claude puede redactar el SQL de zona de los módulos del esquema candidato, que vive fuera del
repositorio. Diego lo decidió al fijar como objetivo que cada módulo llegue al 100 %, o como mínimo
al 90 %, antes de empezar el desarrollo («Escríbelas tú, yo confirmo» y «Por oleadas, con sesiones»).
Condiciones:

- Módulo a módulo y en el orden de dependencias.
- Quien escribe no verifica: redactan las sesiones de módulo; verifica e integra la sesión que coordina.
- Antes de llegar a Diego, cada módulo pasa su batería en PostgreSQL 16 y 17, la mutación del esquema,
  carreras con dos sesiones para cada regla de concurrencia y un revisor independiente cuyas sondas se
  ejecutan.
- Un módulo no cuenta como cerrado hasta que Diego lo confirma. Las cifras separan lo que pasa de
  lo que está confirmado.
- Nada entra al repositorio sin él. El SQL redactado así deja de ser insumo no integrable solo para el
  módulo que Diego haya confirmado.

No alcanza al código Go ni a ningún otro lenguaje, y no levanta los congelamientos de src/ y
docs/linea-base/. La excepción del 2026-10-13 sigue como está.
```

## Cómo se ejecuta

Cinco oleadas, por orden de dependencias. Cada sesión recibe la lista de sus pasos de zona y un
encargo con las reglas de escritura que salieron de la verificación de Riesgo.

| Oleada | Módulos | Pruebas por pasar |
|---|---|---|
| 1 | Plataforma, Identidad y Libro contable | 206 |
| 2 | Mercado y configuración, Documentos legales, Organizadores y Sorteo y premio | 149 |
| 3 | Compra y boletos, Liquidación, Bienes registrables, Regímenes sin recaudación y Crecimiento y Club | 217 |
| 4 | Pagos, Ejecución y Devoluciones | 197 |
| 5 | Entrega y resolución | 102 |

El Libro contable va en la primera oleada y no en una aparte: al preparar las listas se comprobó
que no depende de Plataforma ni de Identidad. Se escribe a la vez y se verifica detrás de ellos.

## La segunda firma, módulo propio

Al verificar la primera oleada se vio que la tabla de solicitudes de firma, `signature_requests`, no existe en
el esquema V20 y no la crea ningún módulo: Identidad la esperaba de Plataforma y Plataforma, de Identidad. De
ella dependen huecos que las sesiones declararon en seis módulos, como asentar sin segunda firma en el Libro.
Sus pruebas están marcadas para un turno posterior y no cuentan para el 90 %: el porcentaje no lo delataba.

El [17/12](decisiones-2026-12-17.md) Diego había aceptado que la segunda firma fuera un bloque propio después
de Identidad. El 19/12 decidió abrirlo como módulo. Su sesión prepara requisitos, batería y decisiones; el SQL
se escribe cuando la primera oleada esté integrada, con las mismas condiciones. El orden de construcción vigente
no cambia: falta que Adrián acepte el del 17/12.

## Estado al registrar

- **Primera oleada lanzada** el 19/12. Identidad y Libro contable entregaron su primera pasada;
  Plataforma seguía escribiendo. Ninguna está verificada.
- **El paso de comisión de Mercado** lo redactó la sesión que coordina, porque Mercado no tiene
  sesión propia. Un revisor independiente rompió la primera versión de dos formas, se corrigió y
  deja el módulo con sus 128 pruebas pendientes en verde. Está a falta del cruce completo y de la
  confirmación de Diego.
- **Ningún módulo está confirmado.** Las cifras del cruce no cambian hasta integrar la oleada.

## Límites

- Este registro no integra nada: el SQL sigue fuera del repositorio.
- Las pruebas y el SQL los escriben agentes. El revisor independiente también es un agente: su
  valor es que no ve el razonamiento del autor y que cada cosa que dice se ejecuta.
- Las reglas que la L3 no pide no se añaden al redactar: se anotan como propuestas para la próxima
  versión.

## Lo que sigue abierto

- La confirmación de Diego, módulo a módulo.
- El párrafo de `.claude/rules/zonas-sin-ia.md`, que solo puede añadir él.
- De la verificación de Riesgo: si las sondas de las reglas sin prueba entran en la batería y
  cuáles de las doce propuestas para la L3 se escriben.
- Lo que espera a Adrián y al abogado no cambia con esta decisión.
