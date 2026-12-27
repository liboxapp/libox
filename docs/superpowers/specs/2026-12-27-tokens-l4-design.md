---
title: "Spec — Tokens de L4 en la aplicación"
status: borrador
tags: [spec, frontend, diseño, tokens]
updated: 2026-12-27
description: Cómo la hoja de estilos y las pantallas siguen los tokens del sistema de diseño L4, qué lo comprueba y qué falta.
---

# Tokens de L4 en la aplicación

La interfaz nació el 03/08 con la paleta y las tipografías del
[spec del marketplace](2026-08-03-marketplace-mock-design.md). El sistema de diseño L4 fijó
después otros valores y la aplicación no los había recogido. Este documento **sustituye la pareja
tipográfica y la paleta del §2 de aquel spec**; el resto sigue igual.

## Qué rige

Los valores salen de `libox-design-tokens-L4-V2.json`, en `docs/linea-base/ARTEFACTOS/`. El V4 de
rev12 trae los mismos valores: solo cambia su cabecera. Las reglas de uso son las del Design System
V9 de rev12, con lo que Diego decidió el 14/12: Manrope como única familia, alojada con la
aplicación, y contraste comprobado por una prueba.

## Cómo queda

| Capa | Dónde | Qué hace |
|---|---|---|
| Valores | `:root` de `src/app/globals.css` | Los de L4, con su nombre: marca, tinta, superficies, estados, degradados |
| Papeles | Los nombres de shadcn (`--primary`, `--muted`…) | Apuntan a los valores; los componentes usan estos |
| Zona | `data-zone="attraction"` | Cambia el fondo y la duración del movimiento en la portada. Lo demás es zona de decisión |

- **Letra:** diez tamaños con nombre (`text-display` a `text-probability`), con su medida de móvil y
  la de escritorio desde 1024 px. Los tamaños de Tailwind (`text-sm`, `text-3xl`…) ya no existen.
- **Pesos:** de 400 a 700. El 800 es solo del logotipo, que ahora es un dibujo y no texto.
- **Estados:** cada uno es una pareja de texto y fondo (`bg-success-bg text-success`). No se mezclan
  colores con opacidad.
- **Foco:** un contorno de 2 px separado 2 px, puesto una vez para toda la aplicación.
- **Sombras:** `shadow-card` y `shadow-hover` en la portada, y `shadow-decision` en lo demás.
- **Texto atenuado** (`text-muted-foreground`): solo etiquetas y datos sobre blanco o sobre el fondo
  de decisión. Las frases usan `text-secondary-foreground`. En la zona de atracción y sobre gris no
  llega a 4.5:1.
- **Campos bajo el dedo:** 16 px aunque la escala pida menos, porque iOS amplía la página si no.

## Qué lo comprueba

`src/tests/unit/design-tokens.test.ts`, dentro de `npm test`:

1. Cada valor de la hoja contra el JSON de L4 más reciente de la línea base. Si se emite otra
   versión, la prueba dice qué cambió.
2. El contraste de cada pareja de texto y fondo: 4.5:1 el texto y 3:1 los bordes y el foco.
3. Que ninguna pantalla use un tamaño, un peso, un color o un anillo de foco fuera del sistema.

## Qué falta

- **Contraste en la página ya pintada**, con `@axe-core/playwright`. Lo pide la decisión del 14/12 y
  necesita una dependencia nueva.
- **Comparación visual** entre versiones, con `toHaveScreenshot`.
- **Recortar la fuente:** el archivo aún contiene pesos que la aplicación no declara, hasta el 800.
- **Cuenta atrás en días y horas** (L4, CD-04). Hoy enseña segundos: es comportamiento, no un valor.
- **Letra ampliada en el móvil:** varias pantallas se salen por la derecha, registrado como BUG-028.
- **Tema oscuro:** L4 no lo define.
