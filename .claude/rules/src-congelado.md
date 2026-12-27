---
paths:
  - "src/**"
  - "backend/**"
  - "e2e/**"
  - "local/**"
  - "Makefile"
  - "package.json"
  - "package-lock.json"
  - "next.config.ts"
  - "tsconfig.json"
  - "components.json"
  - "eslint.config.mjs"
  - "postcss.config.mjs"
---

# Código reservado a Diego y sus sesiones

Decisión de Diego del 2026-12-27. Sustituye al congelamiento hasta D1; el archivo conserva su
nombre porque otros documentos lo enlazan. Diego (`@DianCotrina`) escribe el código de la
aplicación: `src/`, `backend/`, `e2e/`, `local/` y la configuración de la raíz.

- **Cómo se sabe si una sesión es suya:** Diego fija `LIBOX_DESCONGELAR_SRC=1` en su equipo, en
  `.claude/settings.local.json`, que no se sube. Si no está, la sesión no lo es.
- **Las demás sesiones y agentes no crean ni cambian código.** Codex tampoco, salvo en el equipo
  de Diego y a petición suya. Si hace falta un cambio, se le entrega como parche o descripción en
  `docs/` o en Outline. No se activa la variable, no se pide que se active y no se busca otra vía.
- **Qué lo hace cumplir:** el guard E2 (`guard_edit.py`) en Claude Code, y en GitHub el check
  `protected-paths`. Un PR de otra cuenta solo puede cambiar `README.md`, los dos archivos que
  escribe release-please y los documentos de `docs/` (texto, imágenes y ofimática). Quedan fuera
  `docs/linea-base/`, el SQL, la configuración y los `CLAUDE.md` y `AGENTS.md`.
- **Límites:** Codex no ejecuta los guards, y cualquiera puede activar la variable en su equipo.
  El check distingue cuentas, no personas: cada uno trabaja con la suya. Un PR ajeno que toque
  `.github/` podría publicar otro check con el mismo nombre: no te fíes del verde y mira el diff.
- `src/**/CLAUDE.md` queda exento del guard: es documentación. El check no lo exime.

Reservar no autoriza a generar código de las [zonas sin generación asistida](zonas-sin-ia.md) ni a
editar `docs/linea-base/`. La emisión conjunta, el acta y D1 siguen pendientes. Solo Diego cambia
esta regla. Quién más escribe, por ejemplo en el frente de Adrián, lo acuerdan los dos.
