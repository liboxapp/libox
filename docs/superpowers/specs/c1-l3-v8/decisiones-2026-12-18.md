---
title: Decisiones del 18 de diciembre — quién escribe el SQL de los módulos y su integración
status: vigente
tags: [decisiones, modulo-en-turno, sql, zonas, esquema, integracion]
updated: 2026-12-18
description: Diego autoriza que los agentes escriban el SQL de módulo que queda fuera de las zonas sin generación asistida, lo reparte entre las sesiones de módulo e integra trece módulos; las zonas siguen siendo suyas.
---

# Decisiones del 18 de diciembre de 2026

Origen: instrucciones de Diego de la noche del 2026-12-17 y de la madrugada del 2026-12-18, dadas
mientras se trabajaba con la [regla «módulo en turno»](../../../equipo/modulo-en-turno.md). Continúa
el [registro del 16 y 17/12](decisiones-2026-12-17.md). El SQL, las baterías y los resultados están
fuera del repositorio, en `Cowork station/modulo-en-turno/`; el detalle de la integración, en su
archivo `comun/INTEGRACION.md`.

## Decisiones de Diego

| Qué decidió | Con qué palabras | Efecto |
|---|---|---|
| Llevar todos los módulos al 100 %, empezando por los más fáciles de cerrar | «sigue trabajando para tener un 100% de progreso en todos los modulos, empieza por los mas faciles de cerrar primero» | Antes de escribir nada se delimitó qué SQL cae en las zonas sin generación asistida |
| El SQL que queda fuera de las zonas lo escriben los agentes | «Sí, lo de fuera», a la pregunta «¿Escribo yo el SQL de lo que queda fuera de las zonas?» | Sustituye, solo para esos pasos, a «el SQL del módulo lo escribe Diego» del [registro del 15/12](decisiones-2026-12-15.md) y del punto 8 de la regla |
| Repartirlo entre las sesiones de cada módulo | «repartelo en sus sesiones respectivas» | Once sesiones escriben el de su módulo, cada una en su carpeta y sobre la misma base |
| Dejar terminar a las sesiones, pese al consumo | «Que terminen» | Ninguna se detuvo |
| Integrar esa misma noche los tres módulos que cambian tablas comunes | «Esta noche» | Catorce sesiones pusieron al día los datos de ensayo de su batería |

## Qué cambia y qué no

- **Cambia** quién puede escribir el SQL de los pasos clasificados fuera de las zonas: los agentes.
  Diego lo lee antes de integrarlo.
- **No cambian las [zonas sin generación asistida](../../../../.claude/rules/zonas-sin-ia.md).** Su SQL
  lo escribe Diego a mano. La excepción del 13/10 sigue acotada a sus seis reglas.
- **Lo dudoso es de Diego** hasta que él lo libere: pasos de una historia marcada como parcial, o
  que tocan una tabla de zona o una guarda vecina.
- `src/` y `docs/linea-base/` siguen congelados, rev12 sigue fija e integrar un PR sigue siendo
  de Diego.

## Cómo se delimitó

Cada uno de los 295 pasos de escritura de los 17 módulos se clasificó contra dos fuentes: la regla
de zonas del repositorio y la columna «Generación IA» del libro del Backlog V20 de rev12, que marca
81 historias como prohibidas, 9 como parciales y 132 como permitidas.

| Clase | Pruebas pendientes | Quién escribe su SQL |
|---|---|---|
| De zona | 724 | Diego, a mano |
| Dudosa | 278 | Diego, hasta que diga otra cosa |
| Fuera de las zonas | 465 | Los agentes |

Es lectura de agentes, no de Diego. Un paso mixto cuenta entero en la clase más restrictiva. Ocho
pruebas pasaron de «fuera» a «dudosa» porque la sesión de su módulo, al ir a escribirlas, vio que
rozaban una zona.

## Resultado

- **Trece módulos tienen SQL escrito y están juntos en un solo esquema**, como cambio sobre el
  esquema V20 de rev12. Libro contable, Liquidación, Ejecución y Devoluciones no tienen nada fuera
  de las zonas.
- **Sobre ese esquema pasan 457 de las 1.467 pruebas pendientes**, en PostgreSQL 16.15 y 17.11. Las
  824 pruebas de regresión siguen pasando y ninguna sale nula.
- **Quedan 11 pruebas que un agente puede escribir** y esperan a un paso de Diego, y 999 que son
  de Diego.
- **La batería general de rev12 no arranca tal cual** sobre el esquema nuevo: su contexto abre el
  mercado y da de alta usuarios, sorteos y versiones legales como rev12 pasa a prohibir. Con el
  contexto puesto al día, fuera del paquete, sale 400 de 400.
- **Cada batería de módulo vale en los dos esquemas.** Sobre V20 da lo mismo que antes.

## Límites

- **Nadie distinto de un agente ha leído ni las pruebas ni el SQL.** Una mala lectura de la L3
  puede estar en los dos lados.
- No se probó nada con dos sesiones a la vez ni con volumen.
- Los datos de ensayo de quince baterías cambiaron para que arrancaran sobre el esquema completo.
  Se comprobaron sus resultados; no se leyó cada cambio.
- Nada de esto entra en el paquete: rev12 sigue fija y lo escrito se anota para la emisión
  siguiente.

## Lo que sigue abierto

| Qué | De quién |
|---|---|
| Leer el SQL escrito antes de integrarlo | Diego |
| Escribir los cuatro pasos que quedan de «Mercado y configuración»: 13 pruebas | Diego |
| Decir qué pasos dudosos libera, y si separa en Plataforma el arrendamiento de las columnas de catálogo | Diego |
| Qué pasa con un documento bloqueado por otra causa cuando hay autoexclusión permanente | Adrián |
| Las 724 pruebas de zona | Diego, a mano |
