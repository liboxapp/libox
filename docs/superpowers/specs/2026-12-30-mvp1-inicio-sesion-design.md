---
title: MVP1 — entrar, seguir dentro y salir
status: aprobado
tags: [libox, mvp1, autenticacion, sesion, go, nextjs, diseno]
updated: 2026-12-30
description: Diseño corto del inicio de sesión - correo y contraseña, segundo paso del personal, sesión con vencimiento y salida, en lugar de la lista «quién actúa».
---

# MVP1: entrar, seguir dentro y salir

Diseño de la sesión de código, aprobado por Diego el 30/12/2026
([registro](c1-l3-v8/decisiones-2026-12-30.md)). L3, PRD y OpenAPI son los del paquete rev12
(L3 V27 §7.3, PRD V28, OpenAPI V22), fuera del repositorio.

## Para qué

Hoy cualquiera elige quién es en una lista y el servicio se lo cree. Con esto, cada persona
entra con su correo y su contraseña, y el servicio comprueba en cada petición quién es.
Es la condición para que alguien use Libox fuera de una máquina de desarrollo.

## Qué entra

- Página `/ingresar`, y salir desde la cabecera.
- Segundo paso, con código, para el personal (RN-05). Sin él, el personal no entra.
- Vencimiento por inactividad: 15 minutos el personal, 30 los demás (RN-05).
- La lista «quién actúa» y la cabecera `X-Libox-Local-Actor` desaparecen.

**Fuera, en este orden después:** crear cuenta y confirmar el correo; recuperar y cambiar la
contraseña; registrar el segundo factor y cerrar todas las sesiones; Supabase real en
staging. Crear cuenta va aparte porque guarda correo, teléfono y fecha de nacimiento
cifrados, y todavía no hay claves.

## Cómo está hoy

- La base tiene la tabla `app_sessions` con sus reglas, pero `libox_app` no puede leerla ni
  escribirla, y no hay operación que la abra, la compruebe o la cierre.
- Cada cuenta de la semilla ya está vinculada a un proveedor ficticio, `https://auth.libox.test`.
- Las páginas privadas se generan en el servidor de Next, que llama al servicio Go. El
  navegador nunca habla con el servicio.

## Formas de hacerlo

**Quién comprueba la contraseña en local.** En producción será Supabase Auth.

| Forma | A favor | En contra |
|---|---|---|
| **Proveedor simulado propio** (elegida) | Es lo que L3 fija para `dev`; sin descargas ni cuentas | Puede diferir del real: se contrasta en staging |
| Supabase Auth en Docker | Se comporta como el real | Otra descarga, otra base y arranque más lento |
| Proyecto de Supabase en la nube | Es el real | Cuenta, claves e internet; L3 lo excluye de `dev` |

**Dónde guarda la sesión la web.** Diego eligió la A.

| Forma | A favor | En contra |
|---|---|---|
| **A. Cookies que la página no puede leer** (elegida) | Las páginas siguen generándose en el servidor; un guion malicioso no puede llevarse el testigo | Cambia la decisión del 14/12 (DA-G114) |
| B. Como dice L3: testigo de acceso solo en la memoria del navegador | No cambia el canon | El servidor no sabe quién mira: las ocho páginas privadas pasarían a cargarse en el navegador |

DA-G114 admite cookie para renovar, pero limitada a una ruta, y prohíbe el testigo de acceso
fuera de la memoria. Con A, las dos cookies son `HttpOnly`, `Secure` y `SameSite=Lax`, y
llegan a todo el sitio. RN-213 se cumple igual: el servicio solo acepta
`Authorization: Bearer`, así que la aplicación nativa usará lo mismo.

## Piezas

```text
navegador ──cookies──▶ Next ──Bearer──▶ servicio Go ──▶ base (app_sessions)
                                            │
                                            └──▶ proveedor (simulado en local)
```

- **`backend/cmd/localauth`**: proveedor simulado. Imita las rutas de Supabase Auth que usamos
  (contraseña, renovación, código, salida y claves públicas) y firma con ES256. Es un programa
  aparte: el servicio no lleva nada suyo. Solo arranca con `LIBOX_ENV=local` y en 127.0.0.1.
- **`backend/internal/auth`**: comprueba firma, emisor, audiencia, vencimiento y sesión del
  testigo con la biblioteca estándar de Go. Admite solo ES256, el algoritmo que Supabase
  recomienda, y guarda las claves públicas diez minutos. Del testigo no lee roles.
- **Rutas del contrato V22**: `/auth/login`, `/auth/refresh`, `/auth/mfa/challenge` y
  `/auth/sessions/revoke`. Lo que no encaje se anota como hueco del contrato.
- **`src/proxy.ts`**: renueva el testigo antes de generar la página, porque Next no deja
  escribir cookies mientras la genera. Renovar no cuenta como actividad.
- **`src/lib/session.ts`**: sustituye a `currentPerson()` y `actingPerson()`. Un formulario
  enviado desde una pestaña con otra persona se sigue rechazando.

## La pantalla

```text
Ingresa a Libox
Correo       [__________________]
Contraseña   [__________________]
[ Ingresar ]

Cuentas de ensayo (solo en local)
Rosa Quispe, titular        [Usar]
Carmen Salas, cumplimiento  [Usar]
```

- «Usar» rellena el correo y la contraseña de ensayo, para que cambiar de persona siga siendo
  rápido. La contraseña de ensayo es una sola, está a la vista en `local/fixtures.json` y no
  sirve fuera del proveedor simulado.
- Si algo falla, el mensaje es el mismo exista o no la cuenta (RN-201): «El correo o la
  contraseña no son correctos».
- Tras entrar se vuelve a la página de la que se venía, y solo si es una ruta de Libox.
- Si la sesión vence con un formulario a medias, lo escrito se conserva y se pide entrar.

## Lo que hay que pedir a la base

Las reglas de sesión y de subrol son suyas; el servicio solo pregunta. Los nombres son
orientativos.

| Operación | Recibe | Devuelve |
|---|---|---|
| Abrir | emisor, sujeto, sesión del proveedor, `aal`, traza | cuenta y tipo de sesión |
| Comprobar | sesión del proveedor, emisor, sujeto, `aal`, si es pasiva, traza | cuenta, subroles en vigor y estado |
| Cerrar | sesión del proveedor, motivo, traza | estado |

- Abrir se niega si la cuenta no está `ACTIVE`. Hoy el disparador solo rechaza la cerrada y la
  suspendida. **La base no lo hace así, y falta que Diego decida:** una cuenta congelada, restringida
  o bloqueada por minoría de edad sí entra, porque el PRD (RN-151) dice que congelar no impide
  reclamar premios, recibir reembolsos ni disponer del saldo. Lo prohibido lo rechaza cada operación.
- Comprobar mueve la actividad como mucho una vez por minuto, y marca la que venció. Por eso
  devuelve el estado en vez de lanzar un error, que desharía la marca.
- Comprobar exige `aal2` al personal, y recoge el paso de `aal1` a `aal2`.
- Cerrar por reutilización de un testigo escribe además el evento de riesgo.

## Cómo se prueba

- **Go, sin base:** firma alterada, algoritmo `none`, HS256 firmado con la clave pública,
  vencido, otro emisor, otra audiencia, clave desconocida y cambio de clave.
- **Go, con base:** abrir, comprobar, cerrar, y testigo vigente sobre una sesión cerrada.
- **De punta a punta:** entrar y volver a donde se estaba, contraseña mala, personal sin y con
  código, salir en una pestaña y seguir en otra, y entrar sin sesión en cada página privada.
  Las pruebas actuales pasan a entrar por `/ingresar`.
- El vencimiento por tiempo lo prueba la batería de la base, que controla el reloj.

## Límites

- El servicio sigue respondiendo solo en local. Esto no autoriza a desplegar.
- El límite de intentos lo aplica el proveedor. En staging hay que comprobar que distingue a
  cada persona, porque todas las peticiones le llegarán desde nuestro servicio.
- La huella de la dirección IP queda vacía hasta que haya clave para calcularla.
- Las pruebas contra Supabase real (L3 §7.3) son condición para operar y quedan pendientes.
  El proyecto y sus claves los crea Diego cuando toque staging.
