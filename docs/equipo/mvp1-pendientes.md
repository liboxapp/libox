---
title: MVP1 — qué quedó fuera
status: borrador
tags: [mvp1, pendientes]
updated: 2026-12-26
description: Lo que MVP1 no hace todavía, qué le falta a cada cosa y de quién depende.
---

# MVP1: qué quedó fuera

MVP1 funciona solo en tu máquina, con datos ficticios ([cómo probarlo](mvp1-local.md)). Esto falta
para que lo use alguien de verdad.

| Qué falta | Qué necesita | De quién depende |
|---|---|---|
| **Titular por el servicio.** La cuenta viene de la semilla; el servicio solo la hace titular al dar de alta | Una operación de alta de cuenta y su ruta | Diego: módulo de identidad |
| **Verificación de identidad.** El resultado se elige en la pantalla | Proveedor contratado y su integración | Diego y el proveedor |
| **Autenticación.** Quién actúa se elige en una lista | Integrar Supabase Auth en el servicio y en la web | Diego |
| **Cifrado.** Los campos cifrados llevan un byte de prueba | Un KMS y quién guarda las claves | Diego |
| **Idempotencia.** Dos envíos del expediente a la vez pueden dejar dos expedientes | Código de una zona sin generación asistida | Diego, a mano |
| **Contrato V22.** Seis huecos, listados en el [diseño](../superpowers/specs/2026-12-26-mvp1-organizador-design.md#huecos-del-contrato-v22) | Una versión nueva del contrato | Diego y Adrián |
| **Superficie de Adrián.** AD-12 cubre parte de estas pantallas y él tiene un cliente tipado sobre el contrato | Decidir cuál se queda; aquí no se tocó lo suyo | Diego y Adrián |
| **Esquema.** La base se arma con carpetas que no están en el repositorio, así que esto solo arranca donde estén | Integrar el esquema como migraciones | Diego: D1 |
| **Integrar la rama.** El CI rechaza todo cambio en `src/` y en la configuración | Levantar el congelamiento: [parche y advertencia](parches-mvp1-20261226/README.md) | Diego |
| **Despliegue** | Lo anterior, y subir Next.js (abajo) | Diego |

## Antes de desplegar: subir Next.js

La 16.3.0, que ya estaba en `main`, tiene avisos críticos y altos en `npm audit` (26/12/2026). Los
críticos afectan a funciones que `src/` no usa, como `next/og` y `use cache`, o al optimizador de
imágenes, que no se ha comprobado. Uno alto sí toca a MVP1: con GHSA-p3m5-59mp-jv5r, una petición
preparada puede bloquear el servidor si la aplicación tiene Server Actions, y MVP1 añade las
primeras. En local solo escucha en tu máquina. Los avisos llegan hasta la 16.4.4; la última
publicada es la 16.5.3.

## Segundo hito

El sorteo, del borrador al primer boleto pagado, no se empezó: el plazo de las 17:00 llegó antes de
verificar el primero.

## Lo que las pruebas no cubren

- Una arista apagada de verdad: ninguna prueba apaga aristas. El registro del defecto se prueba con
  el rechazo simulado.
- Un titular retirado, o un miembro que no es titular: la base no deja al servicio crear el caso, y las
  pruebas no escriben como dueño. Se podrá probar cuando exista la operación que retira miembros.
