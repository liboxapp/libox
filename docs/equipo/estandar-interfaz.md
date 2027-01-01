---
title: Estándar de interfaz
status: vigente
tags: [equipo, interfaz, diseño, frontend, convenciones]
updated: 2027-01-01
description: Normas para construir y revisar las pantallas de Libox, además del sistema de diseño L4. Qué se añade, qué ya cubre impeccable y qué manda si chocan.
---

# Estándar de interfaz

Instrucción de Diego del 2026-12-27. Rige en toda pantalla nueva y en toda pantalla que se cambie.
Lo que ya existe se corrige cuando se toque, no en una pasada aparte.

## Qué manda

1. El [sistema de diseño L4](../linea-base/LIBOX_DESIGN_SYSTEM_L4_V2.md): colores, letra, componentes
   y textos obligatorios. Los valores en la aplicación están en el
   [diseño de los tokens](../superpowers/specs/2026-12-27-tokens-l4-design.md).
2. Este documento.
3. La skill `impeccable`, que se usa para revisar.

Si una norma de aquí choca con L4, gana L4. Los choques conocidos están resueltos en cada norma.

## Estructura

- **Un solo ancho de página.** El contenedor de L4 §2.5, 1200 px como máximo y centrado, en todas las
  pantallas: `pageWidth`, en `src/lib/utils.ts`. Un texto largo o un formulario puede ser más estrecho
  por dentro, alineado al mismo borde.
- **La fila se pulsa entera.** Si una fila o tarjeta lleva a otra página, responde toda su superficie.
  Hay un solo enlace de verdad, con el nombre de lo que abre, extendido sobre la fila. Si dentro hay otro
  botón, se pulsa aparte.
- **La fila se resalta al pasar por encima** cuando se puede pulsar, y solo entonces. Cambia el fondo; en
  la zona de decisión no sube la sombra (L4 §2.4). Con el teclado se ve igual de claro.
- **Nunca un modal dentro de otro.** Si un modal necesita un segundo paso, el paso ocurre dentro del
  mismo o en una página. Antes de abrir uno, comprobar que no basta con la propia página.
- **Un solo esqueleto de carga.** Un componente compartido, con la forma de lo que va a llegar y su mismo
  tamaño, para que nada se mueva. Late solo mientras hay una petición en curso (L4 §3.4).
- **Un solo enlace.** Siempre `@/components/link`, nunca el de Next.js: si la página siguiente tarda,
  enseña una barra arriba. No se usa `loading.tsx`: con él, una página que no existe respondería como si
  existiera, y quien tiene que ingresar no sería llevado a hacerlo.
- **La barra de desplazamiento es la del sistema.** Se le puede dar color con los tokens y se le reserva
  sitio para que la página no salte. No se sustituye por una propia ni se oculta si hay más contenido.

## Formularios

- **Cada error, debajo de su campo, y todos a la vez.** Dice qué hacer, no que el dato es «inválido». Lo
  calcula `src/lib/organizers/problems.ts` antes de llamar al servicio, que vuelve a comprobarlo y manda.
- **Un solo aviso que se lee en voz alta.** Con un error, el del campo. Con varios, el que está junto al
  botón, que dice cuántos hay. El cursor va al primer campo por corregir y nada de lo escrito se pierde.
- **Lo que no se podrá cambiar se dice antes de enviarlo,** al lado del botón.

## Textos y datos

- **Fechas, importes y cantidades se escriben de una sola forma.** Salen de una función compartida de
  `src/lib`; los componentes no llaman a `toLocaleString` ni a `Intl`. Las horas son las de Lima.

  | Dato | Función | Ejemplo |
  |---|---|---|
  | Importe | `formatPEN`, `solesOf` | S/ 1,000.00 |
  | Cantidad | `formatCount` | 1,200 |
  | Día y hora | `limaDateTime` | 27 de diciembre a las 18:30 |
  | Hora | `limaTime` | 18:30 |

- **Sin caracteres raros.** Ni flechas, ni rayas largas, ni puntos medios para separar datos o adornar:
  se usa una frase, una coma o dos elementos. El punto medio queda para la probabilidad, que L4 §7.3
  fija literal.
- **Sin palabras de relleno.** Fuera las que valdrían para cualquier producto: *potenciar*, *impulsar*,
  *revolucionar*, *experiencia única*, *sin fricciones*, *a otro nivel*. Se dice qué hace Libox, con el
  vocabulario de L4 §7.2.

## Color y adorno

- **Etiqueta de estado, solo para la excepción.** En una lista, lo normal no lleva etiqueta: la lleva lo
  que pide actuar o se sale de lo esperado. En la página de una sola cosa, su estado sí se muestra
  siempre. Los estados de pago y liquidación siguen L4 §5.5.
- **Sin degradados ni resplandores propios.** Solo los tres degradados de L4 §2.2, cada uno en su zona.
  Ningún texto en degradado y ninguna sombra de color.
- **Sin puntos de «en vivo» falsos.** El punto que late solo acompaña a una transmisión que está
  ocurriendo, y solo en la zona de atracción (L4 §5.5).
- **Nunca el icono de destellos,** ni para la inteligencia artificial ni para lo nuevo. L4 §1.2 ya
  prohíbe los destellos en la zona de decisión.

## Antes de diseñar

**Mirar cómo lo resuelven productos reales.** Para una pantalla nueva o un cambio grande, dos o tres
productos que la gente use para lo mismo. En el spec se anota cuáles y qué se toma de cada uno. Se
aprende la solución; no se copian textos, imágenes ni marca.

## Lo que ya cubre impeccable

No se repite aquí en detalle, pero también se exige:

- Sin borde lateral de color en tarjetas o avisos, y con pocos bordes en general.
- Sin rótulo pequeño encima de un título.
- Sin emojis como iconos y sin dibujos que imiten una foto.
- Texto sencillo y el justo. Tras revisar, se quita más.
- Cada botón dice lo que hace, y hay uno principal por pantalla.
- Pocos tamaños de letra. Aquí, solo los de L4 §2.3.
- El color significa algo; no adorna.
- Ninguna cifra inventada.
- Se reutilizan los componentes que existen.
- Todo queda alineado y nada se mueve al cargar.

## Por decidir

Los ejemplos de L4 escriben «1.000» y «0,10 %»; la aplicación usa el formato `es-PE`, «1,000» y
«0.10%». Hasta que se resuelva en el canon no se cambia ninguno de los dos.
