---
title: Decisiones del 30 de diciembre — la web guarda la sesión en cookies que la página no puede leer
status: vigente
tags: [decisiones, mvp1, autenticacion, sesion, web]
updated: 2026-12-30
description: Diego aprueba el diseño del inicio de sesión de MVP1 y cambia la decisión DA-G114 del 14/12 sobre dónde guarda la web el testigo de acceso y el de renovación.
---

# Decisiones del 30 de diciembre de 2026

Origen: Diego pidió empezar el inicio de sesión de MVP1 y aprobó su
[diseño](../2026-12-30-mvp1-inicio-sesion-design.md) en la sesión de código.

## Decisión de Diego

| Qué decidió | Con qué palabras | Efecto |
|---|---|---|
| Guardar la sesión de la web en cookies que la página no puede leer | «Sí, apruébalo», a «¿Apruebas el diseño con la sesión en cookies que la página no puede leer?» | Sustituye, para la web, a la decisión técnica del 14/12 (DA-G114, L3 V27 §7.3) |

## Qué cambia y qué no

- **Cambia** dónde vive el testigo de acceso: antes, solo en la memoria del navegador; ahora, en
  una cookie `HttpOnly`, `Secure` y `SameSite=Lax` que lee el servidor de Next.
- **Cambia** el alcance de la cookie de renovación: antes, `SameSite=Strict` y limitada a una ruta;
  ahora, `SameSite=Lax` y para todo el sitio, porque el servidor renueva antes de generar la página.
- **No cambia** que ningún testigo quede al alcance del código de la página: ni `localStorage`, ni
  `sessionStorage`, ni una cookie legible.
- **No cambia** que el servicio Go solo acepta `Authorization: Bearer`, nunca una cookie. Con eso
  se sigue cumpliendo RN-213 y la futura aplicación nativa usa el mismo mecanismo.

## Por qué

Las páginas privadas se generan en el servidor. Con el testigo solo en la memoria del navegador, el
servidor no sabría quién mira, y habría que rehacer cómo cargan las ocho.

## Pendiente

L3 V27 sigue diciendo lo del 14/12. La próxima emisión tiene que recoger este cambio.
