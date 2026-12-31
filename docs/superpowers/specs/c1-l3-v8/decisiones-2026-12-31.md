---
title: Decisiones del 31 de diciembre — el frontend también se aloja en Render
status: vigente
tags: [decisiones, despliegue, render, vercel, frontend, presupuesto]
updated: 2026-12-31
description: Diego pasa el frontend Next.js de Vercel Pro a Render, junto a la API y el worker. Qué cambia en la L3 V27, cuánto cuesta y qué falta antes de desplegar.
---

# Decisiones del 31 de diciembre de 2026

Origen: Diego preguntó dónde se despliega el código, por qué el backend no está en Vercel y si
convenía llevar también el frontend a Render.

## Decisión de Diego

| Qué decidió | Con qué palabras | Efecto |
|---|---|---|
| Alojar también el frontend en Render | «Sí, a Render», a «¿Registro el cambio del frontend de Vercel a Render?» | Sustituye a Vercel Pro para el frontend, confirmado el 30/09 y conservado en los registros [del 04/10](decisiones-2026-10-04.md) y [del 12/10](decisiones-2026-10-12.md) |

## Por qué

- **El navegador nunca llama al servicio Go.** Lo hace el servidor de Next (`src/lib/organizers/api.ts`).
  Con los dos en Render y en la misma región se hablan por su
  [red privada](https://render.com/docs/private-network), sin salir a internet.
- **Las pantallas piden los datos en cada visita,** sin caché: cuanto más cerca estén la web y la API,
  menos tardan.
- **Un proveedor menos,** con sus accesos, variables y registros.
- **Cambiarlo ahora es barato.** No hay configuración de despliegue en el repositorio, y el código no
  usa nada propio de Vercel.

Lo que se pierde: Vercel hace Next.js, y trae sin configurar la red de distribución y una vista previa
por PR. Render ofrece las dos cosas, con diferencias:

- La [caché en el borde](https://render.com/docs/web-service-caching) viene apagada. Con la opción
  «Common static files» guarda solo archivos estáticos. Con «All files» guarda también páginas, y sin
  las cabeceras correctas podría enseñar a una persona la de otra: no usarla.
- Las [vistas previas](https://render.com/docs/service-previews) se cobran como el servicio que copian,
  por segundos.

## Qué no cambia

Next.js 16 con TypeScript y Turbopack; Render para la API y el worker; Supabase Pro, PostgreSQL 17 y
Supabase Auth; Trigger.dev, solo para trabajos no críticos; y el techo de US$250 al mes.

## Qué cambia en la base de trabajo

La L3 V27 (rev12) nombra a Vercel en estos puntos. La última columna no la dictó Diego: es la
adaptación que se deduce de su decisión, y la fija la próxima emisión.

| Punto de la L3 V27 | Dice | Adaptación |
|---|---|---|
| §0.3, pila | Frontend en Vercel Pro | Servicio web de Render |
| DA-G90, entornos | Un proyecto de Vercel, con una parte para staging y otra para producción | Un servicio `web` por entorno, en la misma región que `api` y `worker` |
| DA-G95, presupuesto | Vercel Pro, US$20 | El servicio `web` de cada entorno (abajo) |
| DA-G26 y D2-G69, secretos | Vercel recibe solo valores públicos, con el almacén `vercel_public` | Un grupo de entorno propio para `web`, también sin secretos |
| DA-G94, accesos | Cuenta nominal y multifactor en Render, Vercel, Supabase y AWS | Lo mismo, sin Vercel |
| DA-G143, registros | Los de Vercel se quedan en Vercel | Los de `web` salen por el flujo de Render, con la misma regla: sin datos personales en claro |

## Cuánto cuesta

Con los tamaños que DA-G95 da a `api` y `worker`, y los [precios de Render](https://render.com/pricing)
del 31/12/2026:

| Concepto | US$ al mes |
|---|---:|
| Vercel Pro | −20 |
| `web` en producción (1 CPU, 2 GB) | +25 |
| `web` en staging (0,5 CPU, 512 MB), si no se suspende | +7 |
| **Diferencia** | **+12** |

Los ≈US$170 de DA-G95 pasan a ≈US$182. Si a producción le bastara el tamaño pequeño, el cambio
ahorraría US$6. Hay que medirlo.

DA-G95 no menciona otras dos cosas:

- **El plan de Render.** El gratuito admite una sola persona. El Pro, US$25 al mes, hace falta en cuanto
  entre otra, porque DA-G94 pide una cuenta por persona, y también para separar la red de staging de la
  de producción. Haría falta igual con solo `api` y `worker`. Con él, ≈US$207.
- **El tráfico de salida.** Con la web en Render se paga allí: US$0,15 por GB por encima de lo incluido,
  que son 5 GB en el plan gratuito y 25 GB en el Pro.

## Qué falta antes de desplegar

1. **El código de hoy no se puede desplegar.** El servicio Go se niega a arrancar fuera de una máquina
   local, y las páginas privadas responden 404 fuera de ella. Es a propósito:
   [esto falta](../../../equipo/mvp1-pendientes.md).
2. **El modo local, apagado también en Render.** Solo miraba si estaba en Vercel, y decide además si
   las cookies de la sesión llevan `Secure`. Hecho el mismo día en
   [liboxapp/libox#88](https://github.com/liboxapp/libox/pull/88).
3. **Quién puede llamar a la API.** Un [servicio privado](https://render.com/docs/private-services) no
   recibe tráfico de internet, pero el aviso de cobro de Mercado Pago necesita una entrada pública, y la
   futura aplicación nativa, también.
4. **Separar staging de producción.** La red privada es común a todos los servicios de una región y un
   espacio de trabajo. Aislarla por entorno pide el plan Pro.
5. **Vistas previas.** Decidir si se activan, qué variables heredan y qué pasa con los PR de otras
   cuentas, porque el repositorio es público.

## Límites

- Lo que se dice de Render sale de su documentación pública, leída el 31/12/2026. No se ha probado
  ningún despliegue.
- Este registro no contrata nada, no crea cuentas, y no edita `docs/linea-base/` ni los paquetes de la
  base de trabajo.
