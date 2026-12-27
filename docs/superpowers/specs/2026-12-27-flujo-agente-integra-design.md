---
title: El agente integra con pruebas
status: aprobado
tags: [harness, git, ci, guards, diseño]
updated: 2026-12-27
description: Cómo integra el agente sus propios PR sin revisión de Diego, qué tiene que probar antes y qué cambios siguen esperándolo.
---

# El agente integra con pruebas

Diego no tiene tiempo de revisar los PR. El 2026-12-27 decidió que el agente los integre solo, salvo
lo difícil de deshacer, y aprobó este diseño. El repositorio sigue público por ahora. Hasta ahora lo
impedía el guard B5, y varios PR han esperado entre 12 y 32 horas.

Quitar B5 sin más no basta: ninguno de los ocho checks obligatorios de GitHub compila ni prueba la
aplicación, así que un PR con la web rota puede salir en verde.

## Objetivo y límites

- **Objetivo:** que un cambio normal llegue a `main` sin que Diego haga nada, con pruebas que se
  puedan consultar después.
- **No cambia:** el PR como registro, las reglas de `main` en GitHub, los demás guards, las
  [zonas sin generación asistida](../../../.claude/rules/zonas-sin-ia.md) ni la suspensión de la
  [revisión humana](../../../.claude/rules/revision-humana.md).
- **Sería un fracaso:** que el agente apruebe su propio trabajo sin haberlo ejecutado, o que un
  cambio reservado entre sin que Diego lo sepa.
- **Queda fuera:** tareas nocturnas, sesiones en la nube y un hook que pruebe al terminar cada turno.

## Opciones

| Opción | A favor | En contra |
|---|---|---|
| **El agente integra con pruebas (elegida)** | No espera a nadie y conserva el registro y las barreras | Hay que cambiar B5 y añadir un check |
| Auto-merge de GitHub | Integra GitHub, no el agente | No actualiza las ramas que se quedan atrás de `main` |
| Sin PR, directo a `main` | Ahorra unos minutos | Quita la única barrera común de un repositorio público |

## El recorrido de un cambio

1. **Probar.** Mientras trabaja, el agente prueba solo lo que tocó. Al final, una vez, lo completo:

   | Qué toca el PR | Qué se exige |
   |---|---|
   | Solo documentos | Los checks de GitHub |
   | Web, servicio Go, `e2e/` o `local/` | `make check`, `make e2e` y revisor nuevo |

2. **Intentar romperlo.** Un subagente que no conoce la conversación recibe el diff y la aplicación,
   con el encargo de encontrar fallos que se puedan reproducir. Como máximo, tres rondas. Si en la
   tercera sigue habiendo fallos confirmados, el PR no se integra y se avisa a Diego.
3. **Abrir el PR** con lo ejecutado, lo no comprobado y las decisiones tomadas.
4. **Esperar los checks** en segundo plano. Si la rama quedó atrás, se rebasa y se esperan otra vez.
   Si hubo conflictos, se repite también el paso 1.
5. **Integrar** el commit exacto que se probó, y avisar a Diego con un mensaje corto.
6. **Si algo sale mal en `main`,** el agente lo revierte con otro PR y lo registra como `BUG-nnn`.

## Lo que espera a Diego

El agente deja el PR listo y se detiene si el cambio toca:

- **Por ruta (lo comprueba el guard):** cualquier `.sql`; `docs/linea-base/` y `verify_corpus.py`; las
  rutas que ya protege E4 (hooks, reglas, agentes, skills, CI y settings); `CLAUDE.md` y `AGENTS.md`.
- **Por contenido (lo decide el revisor):** dinero, sorteo, concurrencia, permisos o borrado de datos,
  aunque estén en Go o en la web. Si el revisor lo ve, o duda, el PR recibe la etiqueta
  `espera-a-diego`. El guard no deja integrar un PR que la lleve o la haya llevado: quitarla no basta.
- **Por origen:** los PR de otras cuentas, los que vienen de un fork y los de release-please.

La parte por contenido depende del criterio del revisor: el guard solo puede comprobar la etiqueta.

## Qué se construye

- **B5, más estrecho.** Deja pasar solo
  `gh pr merge <número> --rebase --match-head-commit <sha>`, y solo si el PR no está en la lista
  anterior y sus checks obligatorios están en verde. Si no puede comprobarlo, deniega. Aprobar PR,
  `--admin`, `--auto` y la vía `gh api` siguen denegados.
- **Un interruptor.** B5 solo se abre con `LIBOX_AGENTE_INTEGRA=1` en el `.claude/settings.local.json`
  del checkout principal de Diego, igual que E2; en el de un worktree no llega a los guards. Sin la
  variable, un agente no integra: así no alcanza al de Adrián, y Diego lo apaga quitando una línea.
- **Un check nuevo, `app`,** en cada PR y en cada cambio de `main`: compila la web, revisa tipos y
  lint, corre Vitest, y compila y prueba el servicio Go.
- **El skill `libox-pr`** pasa a recorrer los seis pasos, y se corrigen la fila B5 del
  [manual](../../equipo/sistema-operativo-ia.md) y las reglas que dicen que integra Diego.

**Límite del check:** el esquema no está en el repositorio, así que en GitHub las pruebas de Go que
necesitan base de datos se saltan y las de navegador no corren. Esas solo las cubre el paso 1, en el
Mac de Diego.

## Quién aplica cada cosa

B5, el CI y los skills son controles sobre el propio agente. La sesión prepara el parche con sus
pruebas y Diego lo aplica:

1. Entran en un solo PR el check `app`, B5, el skill y el manual. Lo integra Diego.
2. Diego añade `app` a los checks obligatorios de `main`.
3. Diego trae los guards nuevos al checkout principal, que es de donde corren, y pone la variable.

Mientras falte cualquiera de los tres pasos, B5 sigue denegando.

## Cómo se sabe que funciona

- Las pruebas del guard cubren cada caso de la lista: PR normal, ruta reservada, archivo renombrado
  desde una ruta reservada, etiqueta, otra cuenta, fork, check en rojo, sin red y sin la variable.
- Un PR con un error de tipos a propósito sale en rojo en `app`.
- El primer PR normal se integra sin intervención, y uno que toca un `.sql` se queda esperando.
