---
title: Plan — MVP1, un organizador del alta a «Activo»
status: borrador
tags: [libox, mvp1, organizadores, plan]
updated: 2026-12-26
description: Tareas para construir el servicio Go, la pantalla y la prueba de punta a punta del alta, el KYB y la activación de un organizador.
---

# Plan de MVP1: un organizador, del alta a «Activo»

> **Para agentes:** se ejecuta con `superpowers:subagent-driven-development`, una tarea cada vez. Ejecutado el 26/12/2026;
> lo que quedó fuera está en [pendientes](../../equipo/mvp1-pendientes.md).

**Goal:** una prueba en el navegador recorre alta, expediente, aprobación y activación contra la base real y lee «Activo».

**Architecture:** Next.js (`src/`) habla por REST con un servicio Go (`backend/`), que llama a PostgreSQL 17 como `libox_app`.
`local/stack.py` levanta y borra todo.

**Tech Stack:** Go 1.26, `net/http`, `pgx` v5; Next.js 16, React 19, Tailwind 4; Playwright, Vitest; PostgreSQL 17 en Docker.

**Spec:** [diseño](../specs/2026-12-26-mvp1-organizador-design.md)

## Global Constraints

- Código, comentarios y nombres en inglés; todo lo que ve el usuario, en español de Perú.
- Nada de código de las cinco zonas: sorteo, dinero, concurrencia y ejecución única, incompatibilidad de subroles, comisión. Sin claves de idempotencia ni bloqueos en Go.
- El servicio no decide quién puede aprobar ni activar: pasa persona y subrol y traduce la respuesta de la base.
- Ningún estado se cambia con `UPDATE`. Una operación de la base por transacción.
- No se escribe SQL de esquema, ni `GRANT`, ni se toca `fsm_transitions`.
- El mensaje de la base no llega al navegador; va al registro del servicio.
- No se tocan `scripts/`, `.github/`, `.claude/rules/`, `.claude/settings.json`, `docs/linea-base/` ni `verify_corpus.py`.
- Dependencias nuevas: solo `github.com/jackc/pgx/v5` y `@playwright/test`, y solo con el sí de Diego.
- Commits convencionales en español, líneas de menos de 100 caracteres, sin atribución a una IA.

## Review Focus

- Un titular abre por URL la ficha de otro: 404, sin nombre ni estado (Tarea 3 y 4).
- Un identificador que no es UUID, o un cuerpo que no es JSON: 404 o 400 en español, nunca 500 (Tarea 2).
- Una segunda alta de la misma persona: 409 con texto claro, no 500 por el índice único (Tarea 3).
- Un nombre vacío, de espacios o de más de 120 caracteres: se rechaza antes de la base (Tarea 2).
- Un vencimiento de hoy: la base lo rechaza y la pantalla lo explica (Tarea 3).

### Task 1: base local y escenario en rojo

**Files:** `local/stack.py`, `local/seed.sql`, `local/fixtures.json`, `playwright.config.ts`, `e2e/organizer.spec.ts`, `e2e/database.ts`, `Makefile`

**Produces:** `stack.py up | e2e [args] | db -- cmd`. Entorno para la API: `LIBOX_ENV`, `LIBOX_DATABASE_URL`, `LIBOX_API_ADDR`,
`LIBOX_LOCAL_FIXTURES`; para la web: `LIBOX_ENV`, `LIBOX_API_URL`; para las pruebas de Go: `LIBOX_TEST_DATABASE_URL`.

- [x] La base carga y la semilla deja «Sorteos Huamán» en `PENDING_KYB` con su expediente `PENDING`.
- [x] El escenario usa los nombres accesibles de la Tarea 4. Seis pruebas, en serie (la sexta, cambiar de persona, salió de la revisión):
  1. Rosa verifica su identidad, da de alta «Sorteos Rosa», presenta el expediente; Carmen aprueba; Jorge activa; la ficha dice «Activo». Como dueño: dos filas en `state_transitions`, dos en `event_outbox`, dos en `audit_events`, con el actor de cada una.
  2. Jorge intenta aprobar «Sorteos Huamán»: aviso de permiso, el expediente sigue «Pendiente».
  3. Jorge intenta activar «Sorteos Huamán»: aviso de que falta el expediente aprobado, sigue «Pendiente».
  4. Luis verifica con resultado «No pasa»: no puede dar de alta y lo dice la pantalla.
  5. Dos aprobaciones a la vez de «Sorteos Huamán»: una transición y un aviso.
- [ ] Se ejecuta y falla porque no hay servicio. No se hizo: Playwright se autorizó cuando el servicio ya se estaba escribiendo.

### Task 2: servicio HTTP, sin base

**Files:** `backend/go.mod`, `backend/internal/localenv/localenv.go`, `backend/internal/clients/clients.go`, `backend/internal/httpapi/{server,errors}.go`, y sus `_test.go`

**Produces:**

```go
// package clients
type Actor struct{ ID, Subrole string } // Subrole is empty for an owner
func (a Actor) IsStaff() bool
type Client struct{ ID, DisplayName, Kind, Market, Status string; KYBStatus *string }
type KYB struct{ ID, Status string }
type Error struct{ Code string; Cause error } // Code: ERR_...
type Service interface {
    List(ctx context.Context, actor Actor) ([]Client, error)
    Get(ctx context.Context, actor Actor, clientID string) (Client, error)
    Create(ctx context.Context, actor Actor, traceID, displayName string) (Client, error)
    SubmitKYB(ctx context.Context, actor Actor, traceID, clientID string) (KYB, error)
    ApproveKYB(ctx context.Context, actor Actor, traceID, clientID, reason, expiresOn string) (KYB, error)
    Activate(ctx context.Context, actor Actor, traceID, clientID, reason string) (string, error)
    VerifyIdentity(ctx context.Context, actor Actor, traceID, result string) (bool, error)
    Verified(ctx context.Context, personIDs []string) (map[string]bool, error)
}
// package localenv
type Person struct{ ID, Name, Role string; Subrole *string }
type Fixtures struct{ People []Person; IdentityProvider string; LegalDocuments []string }
type Config struct{ DatabaseURL, Addr string; Fixtures Fixtures }
func Load(getenv func(string) string) (Config, error) // error unless LIBOX_ENV=local and Addr is loopback
// package httpapi
func New(service clients.Service, fixtures localenv.Fixtures, logger *slog.Logger) http.Handler
```

**Rutas, bajo `/api/v2`:** las del diseño. Cuerpos: alta `{kind, display_name, market}`; decisión `{outcome, reason, expires_on}`;
activación `{reason}`; identidad `{result: "PASS"|"FAIL"}`. Respuestas: las del contrato más `trace_id`; lista `{"clients": [...]}`;
personas `{"people": [{id, name, role, verified, staff}]}`. `X-Trace-Id` se acepta si es UUID, si no se genera, y se devuelve siempre.
`Cache-Control: no-store`.

- [x] Pruebas primero: `Load` falla sin `LIBOX_ENV=local` y con una dirección que no es local; tabla de códigos a HTTP del diseño; el mensaje de la causa no aparece en la respuesta; actor ausente o desconocido, 401; `kind` distinto de `NATURAL`, `outcome` distinto de `APPROVED`, nombre vacío o largo, cuerpo que no es JSON o con campos de más, 400; identificador que no es UUID, 404.
- [x] Implementación y `go test ./...` en verde. Commit.

### Task 3: acceso a la base

**Files:** `backend/internal/clients/postgres.go`, `backend/internal/clients/postgres_test.go`, `backend/cmd/api/main.go`

**Consumes:** `clients.Service`, `localenv.Config`. **Produces:** `func NewPostgres(pool *pgxpool.Pool, fixtures localenv.Fixtures, logger *slog.Logger) *Postgres`

- [x] Pruebas primero, con `LIBOX_TEST_DATABASE_URL`: `current_user` es `libox_app`; camino entero; `ERR_RBAC_FORBIDDEN` con Riesgo aprobando; `ERR_CLIENT_KYB_REQUIRED` al activar sin aprobación; vencimiento de hoy, `ERR_KYB_EXPIRY_NOT_FUTURE`; identidad «No pasa» y después «Pasa»; segunda alta, `ERR_CLIENT_ALREADY_EXISTS`; ficha ajena, `ERR_RESOURCE_NOT_FOUND`; expediente ajeno, igual; dos aprobaciones a la vez, una entra; un `40P01` se reintenta; un defecto llama a `fsm_report_defect` en otra transacción.
- [x] Sin la variable, las pruebas con base se saltan y lo dicen. `make check` siempre la pone.
- [x] Implementación, `make check` sin la parte web en verde. Commit.

### Task 4: pantallas

**Files:** `src/lib/organizers/{api,copy}.ts`, `src/app/organizadores/{layout,page,actions}.tsx`, `nuevo/page.tsx`, `[id]/page.tsx`, `src/components/organizers/*.tsx`, `src/tests/unit/organizers.test.ts`

**Nombres accesibles, que usa el escenario:** selector «Quién actúa», con opciones «Rosa Quispe · Titular»; enlaces «Dar de alta un organizador» y el nombre de cada organizador; botones «Registrar verificación», «Dar de alta», «Presentar expediente», «Aprobar expediente», «Activar organizador»; campos «Resultado de la verificación» (opciones «Pasa» y «No pasa»), «Nombre comercial», «Motivo», «Vence el»; los dos formularios de la ficha llevan `aria-label` «Aprobar expediente» y «Activar organizador» y se ven los dos mientras el organizador está pendiente y su expediente presentado; quien actúa, como en la opción, en `data-testid="current-actor"`; estado con `data-testid="client-status"` y `data-testid="kyb-status"`; errores con `role="alert"`.

**Textos de estado:** `PENDING_KYB` «Pendiente», `ACTIVE` «Activo», `SUSPENDED` «Suspendido», `FROZEN` «Congelado», `CLOSED` «Cerrado»; expediente `PENDING` «Pendiente», `APPROVED` «Aprobado», `REJECTED` «Rechazado», `EXPIRED` «Vencido», sin expediente «Sin presentar».

**Condiciones del escenario:** el aviso de un rechazo sigue visible en `<main>` aunque la ficha se refresque y el formulario desaparezca; «Vence el» trae un año por defecto.

- [x] Pruebas de `copy.ts` y `api.ts` primero; pantalla; sin `LIBOX_ENV=local`, 404.
- [x] `make e2e` en verde. Capturas en 375 y 1280, dos rondas. Commit.

### Task 5: entrega

**Files:** `.claude/launch.json`, `docs/equipo/mvp1-local.md`, `docs/equipo/parches-mvp1-20261226/`

- [x] `make local`, `make e2e` y `make check` desde un clon limpio, con las salidas guardadas.
- [x] Checks del CI en local, revisión final, `security-review`, parche del congelamiento probado en una copia. Commit.
