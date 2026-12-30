---
title: Plan de MVP1 — entrar, seguir dentro y salir
status: vigente
tags: [libox, mvp1, autenticacion, sesion, go, nextjs, plan]
updated: 2026-12-30
description: Tareas del inicio de sesión de MVP1 - proveedor simulado, comprobación del testigo, rutas, sesión en la web y pruebas, con lo que espera a la base.
---

# Inicio de sesión de MVP1: plan de construcción

> **Para quien lo ejecute:** superpowers:executing-plans, tarea a tarea, con la prueba primero.

**Objetivo:** cada persona entra con su correo y su contraseña, y el servicio comprueba en cada
petición quién es.

**Arquitectura:** un proveedor simulado imita las rutas de Supabase Auth. El servicio Go comprueba
el testigo y pregunta a la base por la sesión. El servidor de Next guarda los testigos en cookies
`HttpOnly` y llama al servicio con `Authorization: Bearer`.

**Herramientas:** Go 1.26 con su biblioteca estándar y pgx v5; Next.js 16.3; Playwright.

**Diseño:** [aprobado el 30/12](../specs/2026-12-30-mvp1-inicio-sesion-design.md).

## Reglas de todo el plan

- Sin dependencias nuevas ni descargas.
- El servicio y el proveedor simulado solo arrancan con `LIBOX_ENV=local` y en esta máquina.
- El servicio acepta solo `Authorization: Bearer`, nunca una cookie.
- Solo ES256. Ningún rol se lee del testigo: los subroles los da la base.
- Las reglas de sesión y de subrol no se escriben en Go.
- Ningún mensaje dice si una cuenta existe (RN-201).
- Un testigo o una contraseña no se escriben nunca en el registro.
- Código en inglés; textos de pantalla en español.

## Lo que más puede fallar

1. Dos pestañas renuevan a la vez: las dos siguen dentro (tareas 1 y 6).
2. El proveedor o el servicio no responden al cargar una página: se dice, y no se cierra la
   sesión (tareas 4 y 6).
3. La dirección de vuelta apunta a otro sitio (`//otro.pe`, `/\otro.pe`): se vuelve al inicio
   (tarea 7).
4. El correo llega con espacios o mayúsculas: se entra igual (tarea 3).
5. Alguien del personal abre una página privada sin haber puesto el código: va a la página del
   código, sin dar vueltas (tarea 7).

## Tareas

### 1. Proveedor simulado

**Archivos:** `backend/internal/localauth/localauth.go` y su prueba, `backend/cmd/localauth/main.go`,
`local/fixtures.json`, `backend/internal/localenv/localenv.go`.

**Deja:** `localauth.New(people []Account, options Options) http.Handler`, con las rutas de
Supabase Auth bajo `/auth/v1`: `POST /token?grant_type=password|refresh_token`, `GET /user`,
`POST /factors/{id}/challenge`, `POST /factors/{id}/verify`, `POST /logout?scope=local` y
`GET /.well-known/jwks.json`. Errores con `{"error_code", "msg"}`.

- [ ] Pruebas: entrar da un testigo `aal1` con `iss`, `aud`, `sub`, `session_id` y `exp` a 900 s;
  contraseña mala y correo desconocido dan el mismo `invalid_credentials`; el testigo de
  renovación anterior al vigente devuelve siempre el vigente, y uno más viejo, solo durante 10 s:
  después da `refresh_token_already_used` y cierra la sesión; el código correcto da `aal2` en la
  misma `session_id`; tras salir, renovar da `refresh_token_not_found`.
- [ ] `fixtures.json` gana `email` por persona, `test_password` y `test_code`. El personal tiene
  un segundo factor; los demás, no.

### 2. Comprobar el testigo

**Archivos:** `backend/internal/auth/token.go`, `backend/internal/auth/keys.go` y sus pruebas.

**Deja:** `(*Verifier).Verify(ctx, raw string) (Token, error)`, con
`Token{Subject, SessionID, AAL string; ExpiresAt time.Time}`, y
`NewKeys(url string, client *http.Client) *Keys`.

- [ ] Pruebas de rechazo: firma alterada, contenido alterado, `alg` `none`, HS256 firmado con la
  clave pública, vencido, sin `exp`, otro `iss`, otra `aud`, sin `session_id`, `kid` desconocido.
- [ ] Pruebas de claves: se piden una vez en diez minutos; un `kid` nuevo las vuelve a pedir, como
  mucho una vez cada diez segundos; si el proveedor no responde, el error no es «no válido».

### 3. Hablar con el proveedor

**Archivos:** `backend/internal/auth/provider.go` y su prueba, contra `localauth`.

**Deja:** `Provider` con `SignIn(ctx, email, password)`, `Refresh(ctx, token)`,
`VerifyCode(ctx, access, code)` y `SignOut(ctx, access)`. Las tres primeras devuelven
`Grant{AccessToken, RefreshToken string}`.

- [ ] El correo se envía sin espacios alrededor y en minúsculas.
- [ ] `invalid_credentials` y `mfa_verification_failed` → `ERR_AUTH_INVALID_CREDENTIALS`;
  `refresh_token_already_used` → `ERR_AUTH_TOKEN_REUSE`; los demás de sesión →
  `ERR_AUTH_TOKEN_EXPIRED`; 429 → `ERR_AUTH_RATE_LIMITED`; sin respuesta →
  `ERR_AUTH_UNAVAILABLE` (503).

### 4. Rutas del servicio

**Archivos:** `backend/internal/auth/service.go`, `backend/internal/httpapi/auth.go`,
`server.go`, `errors.go`, `backend/cmd/api/main.go` y sus pruebas.

**Deja:** `POST /api/v2/auth/login`, `/auth/refresh`, `/auth/mfa/challenge` y
`/auth/sessions/revoke` con la forma del contrato V22, y `GET /api/v2/auth/session`, que dice
quién es. Todas las rutas privadas pasan por `actorOf`, que exige el Bearer.
La base queda detrás de `Sessions{Open, Check, Close}`.

- [ ] Pruebas: sin testigo, con la cabecera antigua o con el testigo en una cookie, 401 en cada
  ruta privada; sesión cerrada con testigo vigente, 401; personal con `aal1`, 401
  `ERR_AUTH_MFA_REQUIRED`; reutilización cierra la sesión con `TOKEN_REUSE`; si la base no abre
  la sesión, se cierra la del proveedor y la respuesta es la genérica.

### 5. La sesión en la base · espera a la base

**Archivos:** `backend/internal/auth/postgres.go` y su prueba con PostgreSQL.

- [ ] `Sessions` sobre las tres operaciones que se pidieron el 30/12. Pruebas: abrir, comprobar,
  cerrar, comprobar una cerrada, y cuenta que no está `ACTIVE`.

### 6. La sesión en la web

**Archivos:** `src/lib/session.ts`, `src/proxy.ts`, `src/lib/organizers/api.ts`,
`src/lib/organizers/local.ts` y sus pruebas.

- [ ] Cookies `libox_access` y `libox_refresh`: `HttpOnly`, `SameSite=Lax`, `Path=/` y `Secure`
  salvo en local.
- [ ] El proxy renueva si al testigo le queda menos de un minuto. Con 401 borra las cookies; con
  cualquier otro fallo las deja.
- [ ] `request()` envía `Authorization: Bearer`; la cabecera antigua desaparece del repositorio.

### 7. Entrar y salir

**Archivos:** `src/app/ingresar/page.tsx`, `src/app/ingresar/codigo/page.tsx`,
`src/app/ingresar/actions.ts`, `src/components/site-header.tsx` y sus pruebas. Se borra
`actor-picker.tsx` y se avisa a la sesión de interfaz. `shown-actor.tsx` se queda: sigue haciendo falta que
una pestaña que enseña a otra persona no haga nada.

- [ ] `returnPath(value: string): string`: solo una ruta que empiece por una barra y nada más;
  si no, `/organizadores`.
- [ ] Un formulario enviado con la sesión vencida conserva lo escrito y ofrece entrar.
- [ ] Capturas de móvil y escritorio, dos rondas.

### 8. La pila y las pruebas de punta a punta

**Archivos:** `local/stack.py`, `local/test_stack.py`, `e2e/*.spec.ts`.

- [ ] `stack.py` arranca el proveedor simulado antes que el servicio.
- [ ] Las pruebas entran por `/ingresar`. Nuevas: volver a donde se estaba, contraseña mala,
  personal sin y con código, salir en una pestaña y seguir en otra, y cada página privada sin
  sesión.

### 9. Documentos, revisión y PR

- [ ] `docs/equipo/mvp1-local.md` y `mvp1-pendientes.md`; huecos del contrato que salgan.
- [ ] `make check`, `make e2e`, revisión independiente y PR con la etiqueta `espera-a-diego`:
  toca permisos.
