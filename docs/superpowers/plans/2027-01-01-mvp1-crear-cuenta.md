---
title: Plan de MVP1 — crear cuenta y confirmar el correo
status: vigente
tags: [libox, mvp1, cuentas, datos-personales, cifrado, go, nextjs, plan]
updated: 2027-01-01
description: Tareas del alta de cuenta de MVP1 - cifrado y huellas, proveedor simulado, alta en el servicio, rutas, pantallas y pruebas, con lo que espera a la base.
---

# Crear cuenta en MVP1: plan de construcción

> **Para quien lo ejecute:** superpowers:executing-plans, tarea a tarea, con la prueba primero.

**Objetivo:** una persona crea su cuenta, confirma su correo con un código e ingresa.

**Arquitectura:** el servicio Go calcula huellas, cifra, habla con el proveedor y llama a las
operaciones de la base en el orden de DA-G121. La base decide si el alta se crea, se sustituye o
no hace nada, y lleva todos los límites.

**Herramientas:** Go 1.26 con su biblioteca estándar y pgx v5; Next.js 16.3; Playwright.

**Diseño:** [aprobado el 01/01/2027](../specs/2027-01-01-mvp1-crear-cuenta-design.md).

## Reglas de todo el plan

- Sin dependencias nuevas ni descargas.
- Nada de límites, contadores, bloqueos ni ejecución única en Go: son de la base.
- Ningún mensaje ni código de respuesta dice si una cuenta existe (RN-201).
- Correo, teléfono, fecha de nacimiento, contraseña y código no se escriben en el registro.
- Las claves de ensayo solo sirven con `LIBOX_ENV` en `local` o `sandbox`.
- Código en inglés; textos de pantalla en español.
- No se tocan los archivos que la sesión de diseño tiene abiertos hasta que entren en `main`.

## Lo que más puede fallar

1. El código de un alta confirma otra: el caso de Ana (tareas 3 y 6).
2. El alta se corta entre el proveedor y la base: queda una identidad suelta que impide repetir
   (tarea 3).
3. La respuesta tarda distinto, o da otro código, si el correo ya existe (tareas 3, 4 y 6).
4. Un valor cifrado se copia a otra fila y se lee como suyo (tarea 1).
5. Correo con mayúsculas o espacios, y celular con espacios o sin `+51` (tareas 1 y 5).

## Tareas

### 1. Cifrado y huellas

**Archivos:** `backend/internal/pii/pii.go`, `backend/internal/pii/testkeys.go` y sus pruebas.

**Deja:**

- `Keys`, interfaz: `Current(ctx) (id string, key []byte, err error)`,
  `DataKey(ctx, id string) ([]byte, error)` y `MAC(ctx, purpose, message string) ([]byte, error)`.
- `New(keys Keys) *Vault`, `(*Vault).Seal(ctx, at Place, value string) ([]byte, error)` y
  `(*Vault).Open(ctx, at Place, sealed []byte) (string, error)`, con `Place{Table, Column, Row string}`.
- `(*Vault).EmailHash(ctx, email string) (string, error)`, `PhoneHash` igual, `IPHash` y `DeviceHash`
  para la dirección de origen y el dispositivo, y `HMACVersion = 1`.
- `NormalizeEmail(string) (string, error)` y `CheckPhone(string) error`.

Sobre: versión `1`, largo y nombre de la clave, nonce de 12 bytes y texto cifrado con su etiqueta.
Solo se admiten correos ASCII: así la forma NFC que pide DA-G120 no cambia nada.

- [x] Pruebas: abre lo que cerró; dos cierres del mismo valor son distintos; no se abre en otra
  tabla, columna o fila, ni con un byte cambiado, ni con una clave desconocida, ni cortado.
- [x] Pruebas: misma huella con mayúsculas y espacios; correo y teléfono no comparten clave; la
  huella es `hmac(clave, "email:" + valor)` en hexadecimal minúscula.

### 2. Alta y código en el proveedor simulado

**Archivos:** `backend/internal/localauth/` y `backend/cmd/localauth/main.go`.

**Deja:** `POST /admin/users`, `GET` y `DELETE /admin/users/{id}`, solo con la clave de servicio;
`POST /resend` y `POST /verify`, con `type: signup`. Los códigos de error son los de Supabase Auth:
`email_exists`, `email_address_invalid`, `email_not_confirmed`, `otp_expired`. Cada cuánto se pide
otro código lo limita la base, no el simulador.

- [x] Pruebas: crear y entrar sin confirmar da `email_not_confirmed`, y con la contraseña mala,
  `invalid_credentials`; el código solo vale tras pedirlo, una vez y durante 10 minutos; borrar
  cierra sus sesiones; sin clave de servicio, 401; solo correos `@libox.test`.
- [x] Las cuentas creadas se guardan por una interfaz `Store`, en memoria aquí y en la tarea 6 en
  una tabla del esquema `local_auth`.

### 3. El alta en el servicio

**Archivos:** `backend/internal/signup/service.go`, `store.go` y sus pruebas,
`backend/internal/auth/identities.go`.

- [x] `auth.Identities`, el cliente del proveedor: `Create(ctx, subject, email, password)`,
  `Delete(ctx, subject)`, `SendCode(ctx, email)`, `Confirm(ctx, trace, email, code)` e
  `IsConfirmed(ctx, subject)`. El identificador se elige antes de crear, y el intento lo guarda
  primero: así un corte no deja una identidad que nadie conoce. `IsConfirmed` completa el alta de
  quien confirmó mientras la base fallaba, porque su código ya no sirve.

**Deja:** `(*Service).Register(ctx, trace string, in Input) (challengeID string, err error)`,
`Confirm(ctx, trace, challengeID, code string) error`, `Resend(ctx, trace, challengeID string) error`
y `Requirements(ctx) (Requirements, error)`, sobre una interfaz `Store` con las nueve operaciones.

- [x] Pruebas con un `Store` y un proveedor de mentira: orden de los cuatro pasos; fallo en cada
  uno, y qué se deshace; repetida sin efectos; sustituida, que borra antes la identidad vieja;
  menor de edad en la zona horaria del mercado, el día del cumpleaños incluido; el proveedor
  confirma y la base falla; un correo que no sea `@libox.test` no llega ni a la base.
- [x] Antes de responder solo se valida, se calculan huellas y se abre el intento (L3, D2-G78). La
  identidad, la cuenta y el código van después, aunque la persona se marche. `Wait()` espera a que
  acaben, y lo llama el servicio al apagarse.
- [x] Si se pierde la respuesta de completar, se repite una vez. Si tampoco llega, la identidad se
  queda: la cuenta puede existir, y el alta siguiente con ese correo lo resuelve.
- [x] Cada alta deshace solo su intento, después de intentar borrar su identidad. Las de otras altas
  las borra sin dar por deshecho su intento: si siguen vivas, aún pueden crearla.
- [x] Lo que sigue a la respuesta dura 55 segundos como mucho, menos que los 60 que la base deja
  entre dos altas del mismo correo o teléfono.
- [x] La contraseña admite 72 bytes como mucho, que es lo que lee Supabase Auth. El contrato dice 128
  caracteres; sin este tope, el alta fallaría después de responder y nadie se enteraría.

### 4. Las rutas

**Archivos:** `backend/internal/httpapi/signup.go` y su prueba, `errors.go`, `server.go`.

**Deja:** `POST /auth/register` (202), `POST /auth/verify-contact` (200), `POST /auth/resend-contact`
(202, hueco del contrato) y `GET /auth/register/requirements` (200, hueco del contrato).

- [x] Pruebas: cuerpo idéntico para alta nueva y repetida salvo `challenge_id` y `trace_id`; nunca
  antes de 1000 ms, con reloj de mentira; contraseña de 11 caracteres y de 73 bytes; campo de más;
  nada personal en el registro.
- [x] El mismo mínimo de tiempo al confirmar y al pedir otro código. Con un correo que ya tiene
  cuenta, la base dice «no» sin llamar al proveedor, y esa prisa lo delataría.

- [x] Los requisitos llevan también la huella del texto de cada documento, que vuelve con la
  aceptación (L3, DB-G163). Falta que la base la dé.
- [x] La dirección de la persona llega en `X-Forwarded-For`, con una sola, que pone la web. Las rutas
  no existen hasta que `cmd/api` tenga con qué atenderlas.

### 5. Las pantallas

**Archivos:** `src/app/crear-cuenta/`, `src/components/sign-up/`, `src/lib/sign-up.ts`,
`src/lib/sign-up-api.ts` y pruebas. `/ingresar` gana el enlace y el aviso de correo confirmado.

- [x] Pruebas: el celular se escribe con o sin espacios y sale en E.164; los errores salen junto a
  su campo; la contraseña no vuelve en ninguna respuesta; con sesión abierta no se muestra.
- [x] Revisión en el navegador a 375 px, con la letra al 200 % y con teclado, contra un servicio
  simulado: las operaciones de la base todavía no existen.
- [x] Lo escrito se queda en el formulario, también la contraseña, que se puede mostrar. El alta en
  curso va en una cookie que ningún script lee y que dura una hora desde el último código.
- [x] `proxy.ts` renueva la sesión también en `/crear-cuenta`: sin eso, a quien la tenía por renovar
  se le enseñaba el formulario.

### 6. Juntarlo con la base

**Espera a la base.** Archivos: `backend/internal/signup/postgres.go`, `local/seed.sql`,
`local/seed_market.sql`, `local/fixtures.json`, `local/stack.py`, `backend/cmd/`, `e2e/`.

- [x] El adaptador pone el emisor y el mercado en Empezar, y manda nulo si no hay `User-Agent`. El
  servicio sigue el borrador 5 del contrato.
- [x] `cmd/api` arma el alta, espera a `Wait()` al apagarse y lleva dentro los husos horarios
  (`time/tzdata`), porque la imagen puede no tenerlos.
- [x] `frontdoor` pasa a la web la dirección de quien llama. Es la de `CF-Connecting-IP`, que pone
  Cloudflare, delante de todo servicio de Render; en `X-Forwarded-For` cualquiera puede escribir otra.
- [x] La clave con que el servicio crea y borra identidades se sortea en cada arranque y solo la tienen
  los dos programas que la usan. El proveedor simulado espera a que el servicio entre en la base: si
  fallaran los dos a la vez, Supabase los bloquearía.
- [ ] Poder leer los documentos que se aceptan: la lectura da título, versión y huella, y no el texto.
  `[LEGAL→ABOGADO]` Aceptar algo que la página no enseña vale solo para un ensayo.
- [x] La semilla lleva las huellas de sus correos con las claves de ensayo y una política de
  privacidad de ensayo.
- [x] Pruebas con la base: las del diseño, el caso de Ana entero, dos altas a la vez y un celular con dueño.
- [x] De punta a punta: crear, confirmar e ingresar; menor; correo usado; código malo; el alta que
  sustituye a otra.
- [x] Tiempo: 100 altas nuevas y 100 repetidas, mezcladas y de diez en diez. Medianas de 1.002,25 y
  1.002,29 ms.
- [x] Dos límites para `mvp1-pendientes.md`. Falta uno por origen: sin él se pueden gastar los cinco
  envíos por hora de un correo ajeno, y cada rechazo de un menor escribe un evento de riesgo. Los
  contadores no van en Go. Y el minuto de la base cuenta desde que empieza el alta, así que entre dos
  códigos pasa algo menos: con Supabase hay que comprobar que su propio mínimo no rechace el segundo.
- [ ] Que una cuenta nueva pueda verificar su identidad. Nace sin documento, y la base no deja al
  servicio anotarlo: se ha pedido a la sesión de la base.

### 7. Cerrar

- [ ] Batería completa, revisor independiente y guías: `mvp1-local.md`, `mvp1-pendientes.md` y
  `entorno-de-pruebas.md`. El PR lleva `espera-a-diego`: toca permisos y datos personales.
