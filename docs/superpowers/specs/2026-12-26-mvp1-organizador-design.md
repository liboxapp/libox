---
title: MVP1 — un organizador, del alta a «Activo»
status: borrador
tags: [libox, mvp1, organizadores, go, nextjs, diseno]
updated: 2026-12-26
description: Diseño corto del primer código de aplicación - servicio Go, pantalla y prueba de punta a punta para el alta, el KYB y la activación de un organizador.
---

# MVP1: un organizador, del alta a «Activo»

Borrador de la sesión de código del 26/12/2026. Aprobarlo es de Diego. L3, PRD y OpenAPI
son los del paquete rev12 (L3 V27, PRD V28, OpenAPI V22), que vive fuera del repositorio.

## Meta

Una persona natural da de alta su organizador, Cumplimiento aprueba su expediente, Riesgo lo
activa y la pantalla dice «Activo». Todo pasa por el servicio en Go, que llama a la base como
`libox_app`. Una prueba en el navegador, contra la base real, lo demuestra.

**Fuera:** persona jurídica, rechazo del expediente, sorteos, dinero, autenticación real,
cifrado, idempotencia y despliegue.

## Partes

```text
Navegador ─► Next.js (src/) ──REST /api/v2──► Go (backend/) ──► PostgreSQL 17 (Docker)
             elige quién actúa                 una operación por transacción
```

| Ruta | Qué es |
|---|---|
| `backend/cmd/api` | Arranque: lee el entorno, abre la base y sirve |
| `backend/internal/clients` | Casos de uso y acceso a la base |
| `backend/internal/httpapi` | Rutas, traza, y paso de errores a HTTP y a español |
| `backend/internal/localenv` | Las personas y los datos de la semilla. Solo existe en local |
| `src/app/organizadores` | Lista, alta y ficha |
| `src/lib/organizers` | Cliente HTTP del servicio y textos |
| `local/` | `stack.py` (levanta y borra), `seed.sql` y `fixtures.json` |
| `e2e/` | El escenario, con Playwright |

## Llamadas

| Ruta | Quién | Qué hace en la base | Contrato V22 |
|---|---|---|---|
| `GET /api/v2/clients` | Interno: todos. Titular: los suyos | Lee `clients` y `client_kyb` | **No existe** |
| `POST /api/v2/clients` | La persona | `INSERT` en `clients` y `op_client_member_add`, en una transacción | `createClient` |
| `GET /api/v2/clients/{id}` | Como la lista; fuera de ámbito, 404 | Lee | `getClient`, sin `version` |
| `POST /api/v2/clients/{id}/kyb` | El titular | `INSERT` en `client_kyb` | `submitKyb`, sin evidencias |
| `POST /api/v2/clients/{id}/kyb/decisions` | Quien actúe; decide la base | `client_kyb_apply_transition` | `decideKyb`, con `expires_on` |
| `POST /api/v2/clients/{id}/activation` | Quien actúe; decide la base | `client_apply_transition` | **No existe** |
| `GET /api/v2/local/people` | – | Personas de la semilla y si están verificadas | Solo local |
| `POST /api/v2/local/identity-verifications` | La persona | Dos `op_legal_document_accept`, `op_identity_verification_record` y nivel `L2` | Solo local |

El alta y su titular van juntos porque `INSERT` no es una operación de la base y así no queda
un organizador sin titular. Si la persona no tiene su prueba de vida, no queda nada escrito.

## Reglas del servicio

- **Rol.** Entra como `libox_api` y cada transacción empieza con `SET LOCAL ROLE libox_app`, en
  `READ COMMITTED`. Una prueba lo comprueba.
- **Quién puede.** El servicio pasa la persona y su subrol, y enseña la respuesta de la base. No
  repite la comprobación. Lo único que filtra es el ámbito de lectura y el recurso propio.
- **Interbloqueo (`40P01`).** Repite la transacción entera, hasta tres veces.
- **Defectos.** Los cuatro `ERR_GUARD_*` de defecto dan 500 y se anotan con `fsm_report_defect`
  en otra transacción.
- **Errores.** `{"error": {"code", "message", "trace_id"}}`, como el contrato. El mensaje de la base
  va al registro del servicio, nunca al navegador.
- **Local.** Sin `LIBOX_ENV=local` el servicio no arranca, y la pantalla da 404. Los dos rechazan
  toda petición cuyo `Host` no sea esta máquina, y el servicio, toda base que esté en otra. Escucha en
  `127.0.0.1`. La persona llega en la cabecera `X-Libox-Local-Actor`, que pone Next.js desde
  una cookie. Cada formulario lleva además la persona que nombra la cabecera de la página: si no
  es la de la cookie, porque cambió en otra pestaña, la acción no se hace y se avisa.

| Rechazo de la base | HTTP |
|---|---|
| `ERR_RBAC_*`, `ERR_KYB_APPROVER_SUBROLE` | 403 |
| No existe, o fuera de ámbito | 404 |
| Transición que no vale, falta el KYB, falta la verificación, organizador repetido | 409 |
| Motivo corto, vencimiento que no es futuro, dato con mala forma | 400, como el contrato |
| Defectos y todo lo no previsto | 500 |

## Pantalla

Usa los colores, las letras y los componentes que ya están en `src/`. Un aviso fijo dice que es
un entorno local con datos ficticios y sin cifrar. Arriba, quién actúa, con su nombre y su papel.

- **Lista:** nombre, estado del organizador y del expediente. Botón «Dar de alta».
- **Alta:** primero la verificación de identidad, simulada y con resultado a elegir; después, el
  nombre comercial, que no admite caracteres invisibles. Al personal le dice que lo haga un titular.
- **Ficha:** el estado, un recorrido de cuatro pasos y la acción que toca. La acción se
  enseña a cualquiera que vea la ficha: si no le corresponde aprobar o
  activar, lo dice la base. Presentar el expediente no pasa por una función de la base: que solo lo
  presente el titular lo comprueba el servicio. El vencimiento ofrece fechas desde el día siguiente
  al de la base, que lo cuenta en UTC.

## Decisiones de esta sesión

| Decisión | Qué seguí |
|---|---|
| `pgx` v5 con `pgxpool`, sin ORM; Playwright para el navegador | L3 V27, líneas 465 y 469 (Diego, 14/12). **Introducirlos antes de D1 espera su sí** (`src/CLAUDE.md`) |
| `SET LOCAL ROLE` en cada transacción, no `SET ROLE` al conectar | L3 V27, línea 465: ningún código depende de `SET` sin `LOCAL` |
| `backend/` con `internal/<agregado>`, `go 1.26` en `go.mod` y `Makefile` en la raíz | L3 V27, línea 461 |
| Frontend en `src/` y con npm | El encargo. La L3 (461) dice `frontend/` y pnpm: moverlo es de D1 |
| Aprueba `ADMIN_COMPLIANCE`; activa `ADMIN_RISK` | L3 V27, línea 3989. rev6 en Outline dice otra cosa y está sustituida |
| La identidad es una persona elegida de la semilla | B-4 de Diego, 18/12: proveedores simulados en local |
| Códigos `ERR_CLIENT_*` y `ERR_KYB_*` tal como los da la base | No están en la lista `Error` de V22: hueco del contrato |
| `make local` y `make e2e` sirven la web compilada, cada uno en su carpeta | `next dev` arrancó sin sus letras y con error 500 en 1 de 8 intentos, medido hoy |
| Contenedores aparte para `local`, `e2e` y `check` | Así probar no borra lo que Diego está mirando |

## Huecos del contrato V22

1. No hay ruta para activar ni para listar organizadores.
2. `decideKyb` no trae el vencimiento, y la base lo exige al aprobar.
3. `getClient` y `decideKyb` piden `version`, y `clients` no tiene esa columna.
4. `decideKyb` responde un recibo (`decision_id`, `subject_version`, segunda firma) que la base no da.
   El servicio responde 201 con el expediente y su estado.
5. `submitKyb` exige sesión de verificación y evidencias, que aquí no existen.
6. Los códigos de Organizadores no están en la lista de errores.

## Límites que se aceptan

- **Doble envío.** Dos aprobaciones a la vez: entra una y la otra recibe el error de transición, por
  la base. Dos altas a la vez: la base admite un organizador abierto por persona natural. Dos
  envíos del expediente a la vez pueden dejar dos: lo cierra la idempotencia, que es zona.
- **Datos personales.** Los campos `*_enc` llevan bytes de ensayo. No hay KMS.
- **El esquema no está en el repositorio.** Se lee de dos carpetas de este Mac.

## Pruebas

| Capa | Con qué | Qué cubre |
|---|---|---|
| Go, sin base | `go test` | Configuración, errores a HTTP, entradas |
| Go, con base | `go test` con PostgreSQL 17 | Rol, camino entero, rechazos, doble envío |
| Web | Vitest | Textos y cliente HTTP |
| Navegador | Playwright | El camino de la meta y los tres rechazos, y lo escrito, mirado como dueño |

## Aproximaciones descartadas

- **Next.js directo a la base:** contradice D-10.
- **Generar el servidor desde OpenAPI:** el contrato no trae dos de las seis rutas; para este alcance
  cuesta más que escribirlas.
