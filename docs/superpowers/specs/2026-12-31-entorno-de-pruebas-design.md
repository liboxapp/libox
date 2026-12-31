---
title: Entorno de pruebas gratuito en Render — diseño
status: borrador
tags: [mvp1, despliegue, pruebas]
updated: 2026-12-31
description: Cómo se abre MVP1 en una dirección de internet con clave, sin coste y con datos ficticios; qué se decidió, qué se descartó y qué no cubre.
---

# Entorno de pruebas gratuito en Render

Diego lo pidió el 31/12/2026: «prepara el entorno de pruebas gratuito en render». Las decisiones técnicas de
abajo son del agente, por su delegación del 15/12, y las puede revocar. La guía para montarlo es
[entorno de pruebas](../../equipo/entorno-de-pruebas.md).

## Para qué es, y para qué no

Es para que Diego, y quien él invite, recorran MVP1 desde cualquier equipo antes de abrir: lo mismo que
`make local`, en una dirección de internet y con una base que no se borra al cerrar.

- **No es el staging de la L3 V27** (DA-G90, DA-G95), que es de pago, separa los servicios y usa el acceso de
  verdad. Nada de lo que la L3 exige probar allí se da por probado aquí.
- **No admite datos de personas reales.** El cifrado sigue siendo un byte de prueba (DA-G91 pide datos sintéticos).
- **No admite dinero.** El cobro, la identidad y el acceso siguen siendo los simulados.

## Cómo queda

```text
navegador ──HTTPS──► Render, un servicio web gratuito, un contenedor
                       │
                       ├─ puerta (Go) · lo único que escucha fuera · pide la clave
                       ├─ web (Next.js) ········ 127.0.0.1
                       ├─ API (Go) ············· 127.0.0.1 ──TLS──► Supabase gratuito, PostgreSQL 17
                       └─ acceso simulado (Go) · 127.0.0.1
```

## Decisiones

| Qué | Por qué | Qué se descartó |
|---|---|---|
| **Un servicio con todo dentro** | En el plan gratuito un servicio no recibe tráfico privado, así que una API aparte estaría abierta a internet, con sus rutas de cobro e identidad simulados. Juntas, siguen contestando solo a su propia máquina, como hoy. Además se despierta una cosa y no dos en cadena | Web y API en dos servicios, que es lo que se le propuso a Diego antes de leer el código con detalle |
| **Una puerta con clave delante de todo** | Las contraseñas de ensayo están en este repositorio, que es público: sin ella, cualquiera entraría como superadministrador. Va delante de Next.js, así que una petición sin clave no llega a la versión que tiene avisos de seguridad | La clave dentro de Next.js, que dejaría esa versión expuesta; limitar por dirección, que no existe en el plan gratuito |
| **El acceso sigue simulado** | Con él ya se recorre todo MVP1. Enchufar Supabase Auth pide cuentas, segundos pasos y repetir sus pruebas: es otro trabajo | Supabase Auth desde el primer día |
| **`LIBOX_ENV=sandbox`, un modo aparte** | Lo local sigue exigiendo una base en la propia máquina. El nuevo exige lo contrario: conexión cifrada y el usuario de la aplicación, nunca el dueño. Sin ninguno de los dos, el servicio no arranca, como hasta ahora | Hacer pasar Render por local, que es lo que se acaba de cerrar en liboxapp/libox#88 |
| **La base, en Supabase** | Es el proveedor decidido, y así se prueba en pequeño si acepta los roles y los permisos. No caduca; se pausa tras una semana sin uso | El PostgreSQL gratuito de Render, que se borra a los 30 días |
| **La base se carga desde el Mac de Diego** | El esquema no está en el repositorio, por decisión suya del 27/12. Se arma como en local, se quitan las ayudas de prueba y se copia en once tandas: entera de una vez pide más bloqueos (5.188) de los que da un servidor gratuito (3.840) | Subir el esquema; migraciones, que son D1 |
| **Recargar la base no cambia la contraseña** | Supabase bloquea dos minutos la dirección que falla diez veces en 150 segundos. Con una contraseña nueva, el servicio seguiría llamando con la vieja, y habría que volver a pegarla en Render cada vez | Una contraseña nueva en cada carga, que fue la primera versión |
| **La carga solo escribe en un proyecto vacío o en uno que cargó ella** | Los roles son de todo el proyecto: en otro que ya usara Libox, le cambiaría la contraseña a su servicio aunque las tablas estuvieran en otro esquema | Mirar solo si había tablas en `public`, que fue la primera versión |
| **La carga se niega si el proyecto se creó con *Enable RLS on new tables automatically*** | Esa opción enciende la seguridad por filas en cada tabla nueva. La aplicación no es dueña de las tablas, así que no vería ninguna fila, y sin ningún error | Apagarla desde el guion: es una protección, y quitarla en silencio no le toca |
| **Se despliega a mano** | La base y el código cambian por separado: un despliegue automático rompería el sitio cada vez que `main` pida una base nueva. También cuida los 500 minutos de compilación al mes | Desplegar cada vez que cambia `main` |
| **Go 1.27 y Node 24 en la imagen, fijados por huella** | La L3 pide Go 1.26 como mínimo y Node 24 | Los entornos propios de Render, donde la versión de Go no se puede fijar |

## Partes

- **`backend/cmd/sandbox`** abre la puerta y arranca a la vez el acceso, la API y la web. Hasta que los tres han
  respondido, la puerta enseña una página de espera. Cada programa recibe solo sus variables, pero no es una barrera:
  corren con el mismo usuario, y quien tomara el control de la web podría leer la conexión de la base y la
  clave. Si uno se para, lo vuelve a arrancar, cada vez con más pausa: cada arranque de la API es un intento de
  entrar en la base, y cuenta para el bloqueo de Supabase. Una variable que falta o no sirve sí termina el
  servicio, y el registro dice cuál.
- **`backend/internal/frontdoor`** es la puerta: clave (autenticación básica), aviso de «arrancando», `noindex` en todas
  las respuestas y `/healthz` sin clave, que es lo que mira Render. Lo que se pidió con la clave sale marcado como
  privado, para que ninguna caché intermedia se lo dé a quien no la tiene.
- **`backend/internal/localenv`** admite el modo nuevo con sus condiciones.
- **La web** trata el modo nuevo como el local, salvo en las cookies, que solo viajan por HTTPS, y en una franja que
  avisa de que nada es real.
- **`deploy/sandbox/Dockerfile` y `render.yaml`** describen la imagen y el servicio. La clave la genera Render.
- **`local/sandbox_db.py`** carga la base: `make sandbox-db`.

## Qué relaja, y qué lo compensa

Hasta hoy nada privado funcionaba fuera de una máquina de desarrollo, a propósito. Esto abre una excepción:

- Solo con `LIBOX_ENV=sandbox`. Sin ese valor, en un despliegue la API y el acceso no arrancan, y la web contesta 404
  en todo lo privado. Con él pero sin la puerta delante, la web también, porque ahí solo atiende a su propia máquina.
- La API y el acceso simulado siguen negándose a escuchar fuera de la máquina.
- La clave tiene 256 bits y la genera Render. Quien la tenga puede actuar como cualquiera de las personas ficticias.
- La base es otra, sin datos reales, y la aplicación entra en ella con los mismos permisos que en local.

## Medido el 31/12/2026, en el Mac de Diego

La imagen se construyó para el procesador de Render y corrió con 512 MB contra una base que imita la de Supabase:
dueño sin superusuario, solo conexiones cifradas y 60 como máximo.

- Con 0,1 CPU, la puerta contesta a los 2 segundos y la web entre los 20 y los 45. A esa velocidad se completa un
  sorteo entero, desde el borrador hasta el primer boleto pagado.
- Sin ese límite, las 38 pruebas de navegador pasan a través de la puerta.
- La memoria se queda en unos 400 MB tras 11.344 visitas seguidas.
- Copiar la base tarda unos 10 segundos con la distancia de Lima a Virginia, y ocupa unos 40 de los 500 MB.

**Sin comprobar**, porque pide las cuentas de Diego: los paneles de Render y Supabase, y si el *pooler* de Supabase
admite el usuario propio de la aplicación. Su documentación dice que sí, y hay quien cuenta que no le
funcionó. `make sandbox-db` lo prueba antes de darse por bueno.

## Límites

- Se duerme a los 15 minutos sin visitas y tarda en despertar; al hacerlo, las sesiones abiertas se pierden, porque el
  acceso simulado las guarda en memoria.
- La base sirve unos tres meses: doce tablas se parten por fechas, y ningún programa crea todavía las partes
  siguientes. Volver a cargarla lo renueva.
- La conexión con la base va cifrada, pero no comprueba quién es el servidor. Para datos reales haría falta.
- El servicio entra en cualquier base que le den, si va cifrada y con el usuario de la aplicación. Cuando exista otra
  que no sea de pruebas, tendrá que negarse.
- Las tablas están en `public`, no en el esquema propio que pide la L3 (DA-G27). A cambio, se retiran los permisos de los
  tres roles de la API de datos de Supabase y se apaga esa API.
- Subir Next.js sigue pendiente para cualquier despliegue sin puerta.
