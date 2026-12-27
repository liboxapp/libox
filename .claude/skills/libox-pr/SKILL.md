---
name: libox-pr
description: Lleva un cambio terminado hasta `main` — lo prueba, un revisor nuevo intenta romperlo, abre el Pull Request con la plantilla del equipo (sin trailers de IA) y lo integra si no es de los que esperan a Diego. Úsalo cuando el trabajo esté listo para integrar.
---

# Llevar un cambio a `main`

Diego no revisa los PR: decide el agente, con pruebas. Diseño y motivos en
`docs/superpowers/specs/2026-12-27-flujo-agente-integra-design.md`.

## 1. Probar

Mientras trabajas, prueba solo lo que tocaste. Al final, una vez, lo completo, y con el árbol limpio:

| Qué toca el PR | Qué se exige |
|---|---|
| Solo documentos | `markdownlint-cli2`; `verify_corpus.py` si toca el canon |
| Web, `backend/`, `e2e/`, `local/` o su configuración | `make check` y `make e2e` |

Si algo falla y no es del cambio, dilo en el PR; no lo des por bueno ni lo ocultes.

## 2. Que otro intente romperlo

Solo si toca la aplicación. Lanza un subagente nuevo, sin contarle esta conversación ni por qué crees
que funciona. Dale el diff y cómo arrancar la aplicación (`make local`), y pídele tres cosas:

- **Fallos que pueda reproducir,** con lo que ejecutó. Los que no se reproducen no cuentan.
- **Si el cambio toca dinero, sorteo, concurrencia, permisos o borrado de datos,** aunque sea en Go o
  en la web. Si duda, la respuesta es sí.
- **Si el cambio debilita cómo se prueba:** `Makefile`, los scripts de `package.json`, la configuración de
  Vitest o Playwright, o pruebas borradas o saltadas. Si lo hace sin un motivo claro, cuenta como fallo.

Corrige y repite con otro subagente, tres rondas como máximo. Si en la tercera quedan fallos
confirmados, abre el PR con la etiqueta `espera-a-diego` y avisa a Diego.

## 3. Abrir el PR

1. Comprueba (si algo falla, corrígelo antes de seguir):
   - La rama no es `main` y se llama `<type>/<kebab>`.
   - `git config user.email` termina en `@liboxapp.com`.
   - Los commits siguen Conventional Commits en español y no llevan `Co-Authored-By`,
     `Generated with` ni `noreply@anthropic.com`.
   - El repositorio es público: el diff no lleva claves, datos personales ni textos de terceros.
2. `git push -u origin <rama>` (si ya existía y se rebasó, con `--force-with-lease`).
3. `gh pr create --base main --title "<type>(<scope>): <resumen>" --body-file <archivo>`, con este
   cuerpo y sin mencionar la herramienta:

   ```
   ## Qué
   <una o dos frases>

   ## Por qué
   <motivo, hallazgo o decisión que lo origina; enlaza spec o BUG-nnn si existe>

   ## Verificación
   - [x] <comando ejecutado y resultado>

   ## Sin comprobar y decisiones
   <lo que no se probó, lo que decidiste sin preguntar y lo más difícil de deshacer>
   ```

4. Si el revisor dijo que sí a la segunda pregunta, o quedaron fallos tras la tercera ronda:
   `gh pr edit <n> --add-label espera-a-diego`, y comprueba que quedó puesta con
   `gh pr view <n> --json labels`. Si no, no sigas. Un PR que la llevó alguna vez solo lo integra Diego,
   aunque se le quite.

## 4. Integrar

1. Espera los checks en segundo plano: `gh pr checks <n> --required --watch --fail-fast`.
   Si responde `no checks reported`, aún no han arrancado: espera un minuto y repite.
2. Si la rama quedó atrás, rebasa sobre `origin/main`, sube y espera otra vez. Si hubo conflictos,
   repite también el paso 1.
3. Integra el commit que probaste, sin nada más en la orden:
   `gh pr merge <n> --rebase --match-head-commit <sha completo>`.

El guard B5 lo deniega si el PR espera a Diego: toca rutas reservadas (`.sql`, línea base, guards,
reglas, agentes, skills, CI, settings, `CLAUDE.md`, `AGENTS.md`), lleva o llevó la etiqueta, es de otra cuenta
o Diego no ha activado `LIBOX_AGENTE_INTEGRA`. **Una denegación no se rodea:** deja el PR listo y avisa.

## 5. Avisar

Un mensaje corto a Diego: qué entró, con el enlace; qué no se comprobó; qué decidiste. Si el PR lo
espera a él, dile por qué.

Si después algo falla en `main`, revierte el cambio con otro PR por este mismo camino y regístralo con
`/libox-registrar-issue`.
