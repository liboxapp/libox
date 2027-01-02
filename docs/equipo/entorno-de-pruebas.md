---
title: Entorno de pruebas en Render — montarlo y usarlo
status: borrador
tags: [mvp1, despliegue, pruebas]
updated: 2027-01-01
description: Cómo abrir MVP1 en una dirección de internet con clave, gratis y con datos ficticios; cómo actualizarlo, cómo recargar la base y qué hacer si no abre.
---

# Entorno de pruebas en Render

Es MVP1 en internet, para usarlo desde cualquier equipo o enseñárselo a alguien. Solo entra quien tenga la
clave, y nada de lo que hay dentro es real. No es producción ni el staging de la L3: el porqué está en el
[diseño](../superpowers/specs/2026-12-31-entorno-de-pruebas-design.md).

## Montarlo

Hacen falta una cuenta gratuita en [Supabase](https://supabase.com/dashboard), otra en
[Render](https://dashboard.render.com), y un Mac donde ya funcione [`make local`](mvp1-local.md), con Docker en marcha.
En Render, no añadas una tarjeta: sin ella, al agotar lo gratuito el servicio se para en lugar de cobrar.

1. **En Supabase, crea el proyecto,** en una organización con plan *Free*. Guarda la contraseña de la base.
   - En *Region*, pulsa *Need a specific region?* y elige *East US (North Virginia)*, junto a Render. Después no se puede
     cambiar. Si solo ofrece *Americas*, elígela: la dirección del paso 2 dice cuál te tocó. Si no es `us-east-1`, pon
     la más cercana en `region`, en `render.yaml`, antes del paso 3.
   - En *Data access*, desmarca *Enable Data API* y deja sin marcar *Enable RLS on new tables automatically*: con ella,
     la aplicación no vería ninguna fila.
2. **En el Mac, copia la base.** Desde la carpeta del repositorio:

   ```bash
   make sandbox-db
   ```

   Te pide la dirección del proyecto, que está en Supabase: botón *Connect*, pestaña *Direct*, opción *Session pooler*.
   Después, la contraseña de la base. No las muestra ni las guarda. Al acabar deja en el portapapeles la conexión del
   servicio.
3. **En Render, crea el servicio.** *New > Blueprint*, pulsa *Connect* junto a `liboxapp/libox`, ponle un nombre y deja
   la rama `main`. Pega la conexión donde pide `LIBOX_DATABASE_URL`, pulsa *Deploy Blueprint* y espera a que compile.
   - Si copiaste otra cosa antes de pegarla, la conexión se perdió: no se guarda en ningún otro sitio. Repite
     `make sandbox-db`, escribe «reemplazar» y contesta «no», y te da otra.
   - Después de pegarla, copia cualquier otra cosa para que no se quede en el portapapeles.
4. **Entra.** La dirección está en la página del servicio, y la clave, en *Environment*, como `LIBOX_SANDBOX_PASSWORD`.
   Cuando el navegador pida usuario y contraseña, pon cualquier usuario y esa clave. Dentro, el recorrido es
   [el mismo que en local](mvp1-local.md#verlo).

La conexión y la clave no se escriben en ningún archivo, mensaje ni documento: viven en Render.

## Usarlo

- **Se duerme** a los 15 minutos sin visitas. La siguiente lo despierta en uno o dos minutos, y hay que volver a
  ingresar.
- **Supabase lo pausa** tras una semana con poco uso, y antes avisa por correo. Se reactiva en su panel, con *Resume
  project*, sin perder nada.
- **Para invitar a alguien,** pásale la dirección y la clave en privado. Quien la tenga puede actuar como cualquiera de
  las personas ficticias, también como superadministradora, y todos ven los mismos datos.
- **Para echar a alguien,** cambia `LIBOX_SANDBOX_PASSWORD` en *Environment*, con 20 caracteres o más, y pulsa *Save
  and deploy*. Vale para todos.
- **No escribas datos de personas reales,** tampoco al crear una cuenta: las claves con que se cifran están en el
  repositorio, que es público. El correo tiene que ser inventado; inventa también el celular y la fecha.
- **Las cuentas creadas aquí se conservan** aunque el servicio se duerma, y se borran al volver a copiar la base.
- **Supabase avisará de que las tablas no tienen RLS.** Aquí no cambia nada: ninguno de los roles de su API llega a
  ellas, y la aplicación entra con el suyo.

## Actualizarlo

- **El código no se actualiza solo.** En Render, *Manual Deploy > Deploy latest commit*. Render lo da por bueno en cuanto
  abre la puerta, aunque lo de detrás no llegue a arrancar: entra y compruébalo.
- **La base se vuelve a copiar** con `make sandbox-db` cuando cambia el esquema que carga `make local`, o para empezar de
  cero. Borra lo que se haya hecho en ella. Escribe «reemplazar» y, si Render ya tiene la conexión, «sí»: así allí
  no hay que tocar nada. Si cambian las dos cosas, primero la base y después el código: con una base
  anterior al 01/01/2027, el código nuevo se queda en «Libox está arrancando». Si solo cambia la base, pulsa después *Manual
  Deploy > Restart service*, para que se olviden las cuentas que había.
- **Hazlo al menos cada tres meses.** La base llega preparada para ese tiempo; después rechaza lo que se le escriba.

## Si algo falla

El registro del servicio está en Render, en *Logs*.

| Qué ves | Qué hacer |
|---|---|
| «Libox está arrancando» durante más de cinco minutos | Mira si Supabase pausó el proyecto. Si no, busca `ERROR` en el registro |
| `password authentication failed` en el registro | La conexión ya no vale. Repite `make sandbox-db`, contesta «no» y pégala en *Environment*, en `LIBOX_DATABASE_URL`, con *Save and deploy* |
| `circuit breaker` en el registro | Supabase bloquea un par de minutos a quien falla varias veces la contraseña. Corrige la conexión y espera |
| El servicio no arranca y dice qué variable falta o no sirve | Corrígela en *Environment* |
| `make sandbox-db` dice que Supabase no acepta la contraseña | Es la de la base, no la de tu cuenta. Si no la tienes, pulsa *Reset database password* en *Connect*, junto a la dirección, y copia la dirección otra vez: ya lleva la nueva, y la orden no te la pide |
| `make sandbox-db` dice que la copia se quedó a medias | Repítela: empieza de nuevo sin preguntar, y la conexión que da es otra. Pégala en Render |
| `make sandbox-db` dice que la base se copió, pero la aplicación no entra | La conexión nueva ya está en el portapapeles. Pégala en Render y mira el registro a los cinco minutos: Supabase tarda en aprender una contraseña |
| `make sandbox-db` se niega porque el proyecto tiene cosas que no puso, o por *Enable RLS on new tables automatically* | Usa un proyecto vacío, creado como en el paso 1 |

## Quitarlo

Borra en Render el servicio y también su Blueprint, que si no lo vuelve a crear, y en Supabase el proyecto. No deja
nada más.
