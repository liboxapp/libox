---
title: Prompt para Codex — run 20261212-harness
status: obsoleto
tags: [auditoria, run, harness, codex]
updated: 2026-12-13
description: Petición prevista para Codex en la revisión del harness; no se lanzó, por decisión de Diego del 2026-12-13.
---

# Prompt para Codex

**No lanzado.** El 2026-12-13 Diego decidió que Codex no revisa este run y que ocupe su lugar un
tercer revisor que ejecuta: un agente de Claude, declarado como tal. Este prompt se conserva como
registro. No existe `codex-report.md` y no se fabrica.

Diego lo lanza en una sesión de Codex abierta en la raíz del repositorio. Claude no ejecuta ni
simula esta revisión.

```text
Usa la skill .claude/skills/libox-system-design-audit/SKILL.md como revisor Codex.
Revisa de forma independiente el SHA y alcance del manifest.md de
docs/audits/20261212-harness/ (objetivo: harness; SHA
1e92f613644a2486e2af1826ccd7cbefb502125a).
Trabaja desde el checkout Codex exclusivo indicado en run.json:
/Users/diegocotrina/Claude/Cowork/Liboxapp/Libox/.git/libox-audit-runs/20261212-harness/codex
Lee brief.md y checks.md de esa carpeta del run: traen el alcance, los doce incidentes reales
(I-01 a I-12), las verificaciones del coordinador y las siete preguntas.
Ten en cuenta dos correcciones al brief, comprobadas después por recuento de llamadas únicas:
I-01 son 20 bloqueos de guard_bash, no 39, y ninguno escribía en una zona protegida; I-04 son 3
bloqueos de E4, todos en .claude/rules/, y ninguno en .github/workflows/.
Hay un incidente posterior al brief, I-13 (verificaciones 28 a 39 de checks.md): desde el
2026-12-02 GitHub bloquea pull_request_target en repositorios públicos, así que los checks
obligatorios protected-paths y commit-policy no arrancaban y ningún PR podía integrarse en main.
El 2026-12-13 se resolvió con una política de Actions del repositorio limitada a ese workflow.
Valóralo como caso: qué control quedó sin efecto, si esa salida es la que menos relaja y qué
impediría que vuelva a pasar sin aviso.
No leas fable-report.md, opus-report.md ni synthesis.md antes de entregar tu informe.
Tu enfoque adicional: evidencia reproducible, contradicciones y límites de los controles.
A diferencia de los otros revisores, tú puedes ejecutar: hazlo solo sobre tu checkout o sobre
una copia desechable, nunca sobre el checkout real, y registra comando, salida y código.
Ensaya H-01 a H-08 del contrato con datos sintéticos y marca como pendiente lo que no ejecutes.
Comprueba en particular, con ejecución: si guard_bash permite una orden cuando shlex falla por
una comilla sin cerrar; si un heredoc de Python que escribe en src/ pasa el guard; qué imprime
session_status.py en un worktree cuya rama difiere de la del checkout principal; y si las
herramientas MCP quedan fuera de los matchers de .claude/settings.json.
Usa docs/superpowers/specs/ai-audit-harness/report-template.md para tu informe.
Devuelve el informe al coordinador para guardarlo mediante el subcomando report, o guárdalo tú
como codex-report.md si Diego te lo pide, sin modificar el objeto auditado ni sobrescribir
intentos anteriores. No leas secretos ni vuelques variables de entorno.
```

Al recibir el informe, el coordinador lo guarda con
`python3 scripts/audit/run.py report 20261212-harness --scope harness --filename codex-report.md`,
ejecuta `validate` y emite la síntesis definitiva como `synthesis-attempt-2.md`.
