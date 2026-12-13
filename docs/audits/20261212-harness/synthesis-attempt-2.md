---
title: Síntesis definitiva — run 20261212-harness
status: vigente
tags: [auditoria, run, harness]
updated: 2026-12-13
description: Cierre del audit del harness con tres revisiones (Fable, Opus y un tercer revisor que ejecuta, en lugar de Codex). Qué se aplicó, qué sigue abierto y qué no es una frontera real.
---

# Síntesis definitiva del coordinador

**Cierre con tres revisiones, ninguna de Codex.** El 2026-12-13 Diego decidió que Codex no revisa
este run y que ocupe su lugar un tercer revisor que ejecuta: un agente de Claude, declarado como
tal. No hay `codex-report.md` y no se fabrica. Esta síntesis sustituye a la provisional
(`synthesis.md`), que se conserva. No autoriza cambios en el corpus ni levanta ningún freeze.

## Identificación

- Run `20261212-harness`, objetivo `harness`, SHA `1e92f613644a2486e2af1826ccd7cbefb502125a`.
- Fable: 14 hallazgos. Opus: 16. Tercer revisor: 19 (R3-01 a R3-16 sobre el SHA auditado y R3-17 a
  R3-19 al contrastar con `main` en `2f0771e`). Los tres dictaminan **requiere cambios**.
- El tercer revisor trabajó sobre copias sin `.git`, con el mismo `brief.md` y las verificaciones 1
  a 15, sin los informes de los otros dos. Sus documentos son `tercer-revisor-fase-a.md` y
  `tercer-revisor-report.md`.
- Modelos solicitados: `claude-fable-5-1`, `claude-opus-5-5` y Opus para el tercero. Efectivos: no
  verificados.
- `validate` al cierre, desde el SHA auditado: código 0.

## Cuánto fiarse del tercer revisor

- Entregó un script que repite sus 268 comprobaciones (134 por árbol). El coordinador lo ejecutó:
  268 coinciden y 0 difieren.
- El coordinador contrastó aparte una muestra sobre otra copia de `main`, con su propio script: los
  10 rodeos de la muestra pasan el guard y 5 de 6 órdenes inofensivas se deniegan.
- Ninguna orden de prueba se ejecutó: cada una se pasó al guard como texto.
- No pudo comprobar, por no tener red: el ruleset y la política de Actions de GitHub, el
  comportamiento real de los matchers en Claude Code, y si `gh` y la API aceptan dos de las formas
  de aprobar que propone. H-06 no tiene control ejecutable.

## Qué no cubre este cierre

Los tres revisores son modelos de Claude: la independencia frente a Claude queda sin cubrir. El
incidente I-13 (`pull_request_target`) no tuvo revisión con acceso a GitHub. Los parches los
escribieron agentes coordinados por la misma sesión que los verificó.

## Conciliación final

| Tema | Fable | Opus | Tercero | Evidencia decisiva | Estado al cierre |
|---|---|---|---|---|---|
| `guard_bash` bloquea órdenes inofensivas | F-01 | OPUS-02 | R3-06, R3-19 | De 26 órdenes inofensivas, el SHA auditado deniega 4 y `main` 8 | **Abierto y peor.** Los parches 04 y 05 añadieron cuatro denegaciones: dos heredocs de solo lectura, un GET de `…/pulls/N/merge` y `git restore .`, que es discutible. El parche 06 relaja y espera a Diego; el GET se corrige sin relajar |
| `guard_bash` permite cuando no puede analizar | F-13, riesgo aceptado | OPUS-02 | R3-01, R3-17, R3-18 | Comilla sin cerrar: de permitir a denegar. `git -C; …` sigue permitiendo con aviso | **Parcial.** PR #52 (`74b99cd`). Sigue permitiendo ante una excepción interna, y el respaldo línea a línea no mira `cp` ni intérpretes |
| Vías de escritura por shell en rutas protegidas | F-03 | OPUS-03 | R3-02 | De 30 órdenes, el SHA auditado permite 20 y `main` 14 | **Parcial.** Cubiertos el heredoc de intérprete y `git checkout`, `restore` y `apply`. Siguen: script en archivo, `sh -c`, `env python3 -c`, `git reset --hard`, alias de git, `perl -pi` |
| E4 no cubre todo lo que se ejecuta; el CI no vigila el harness | F-03, F-04 | OPUS-01 | R3-03, R3-04 | `check_protected_paths` marca 0 de 6 rutas del harness | **Parcial.** E4 ampliado (PR #52, `aef7b9f`). Fuera: `verify_corpus.py` y `.claude/commands/`. El CI sigue sin vigilar ninguna ruta de E4 |
| E4 sin autorización a mitad de sesión | F-04 | OPUS-04 | — | Verificación 75 | **Documentado.** En la app de escritorio la variable declarada en `settings.local.json` no llegó a los hooks |
| El resumen de inicio informa otra rama y un motivo caducado | F-05 | OPUS-05 | R3-09, R3-10 | El tercero lo ejecutó en los dos árboles | **Cerrado.** PR #52 (`c1bcce9`) |
| Los hooks corren desde el checkout principal | incertidumbre | pregunta 5 | R3-09 | Verificaciones 80 y 81 | **Mitigado.** Diego trajo los scripts de `main` el 13/12. El diseño no cambia |
| Motivo del freeze caducado | F-02 | OPUS-06 | R3-08 | Fuentes con postura de stack: de 4 a 2 | **Parcial.** Mensajes corregidos. `src-congelado.md` sigue diciendo «.NET 8 … ASS-002 abierto», y el CI impide tocarlo |
| Runners flotantes | F-06 | OPUS-07 | R3-15 | 0 flotantes y 7 fijados | **Cerrado.** PR #44 y #46; prueba en PR #52 |
| Espejo de Outline roto | F-07 | OPUS-08 | R3-13 | Ya no existe | **Cerrado de otro modo.** Diego decidió retirarlo (PR #50 y #52) |
| El verificador acredita otra línea base; B3 | F-08 | OPUS-09 | R3-11, R3-14 | Sin `verify_corpus.py`, el commit del canon pasa con aviso | **Parcial.** Alcance declarado. B3 sigue permitiendo si el verificador falta, y rev9 sigue fuera del repositorio |
| Datos caducados en las instrucciones | F-09 | OPUS-10 | R3-08 | `grep` documental | **Cerrado** (PR #46 y #51), salvo el bloque `nextjs-agent-rules` de `AGENTS.md` y el pin de modelos del audit |
| Canon fuera del repositorio, sin huellas | F-10 | OPUS-11 | R3-14 | Un `Write` sobre un paquete `revN` pasa | **Abierto** |
| Zonas sin IA y otros canales | F-11 | OPUS-12 | — | — | **Cerrado** en el texto (PR #52). No hay control técnico |
| Outline no entrega comentarios completos | F-12 | OPUS-13 | — | No ejecutado: sin red | **Parcial.** Aviso en la skill. El parche 10 relaja y espera a Diego |
| Herramientas MCP sin guard | mención | OPUS-14 | R3-05 | Los matchers son `Bash` y las herramientas de edición; `context-mode` ejecuta shell | **Abierto.** Ahora lo sostienen dos revisores y el coordinador leyó los matchers |
| Integrar o aprobar un PR | — | OPUS-15 | R3-07 | B5 deniega la forma directa; cinco formas indirectas pasan (R11 a R16) | **Parcial.** PR #52 (`7cacf74`). Con cero aprobaciones obligatorias no hay otra barrera |
| El saneador | — | OPUS-16, redacta de más | R3-12, deja pasar 4 de 10 credenciales sintéticas | — | **Abierto** en los dos sentidos |
| Lógica de CI sin pruebas; el PR ejecuta su propio código | F-14 | OPUS-08 | R3-04 | — | **Parcial.** Dos pruebas de políticas (PR #52) |
| I-13: `pull_request_target` bloqueado | — | — | R3-16, sin red | Verificaciones 28 a 39 | **Cerrado** con la política 31075 (PR #46 y #48). Nada avisa si la política cambia |
| Actions en Node.js 20 | — | — | — | — | **Cerrado.** PR #47; prueba en PR #52 |

## Lo que añade la ejecución

Con los nueve parches integrados, `main` corrige 3 de los 16 hallazgos del tercer revisor sobre el
SHA auditado, corrige 9 en parte y deja 4 abiertos. Probó 36 formas de escribir en una ruta
protegida o de integrar o aprobar un PR contra los guards de `main`: 31 no se deniegan.

Los guards locales son heurísticas sobre el texto de una orden. Reducen errores; no son una
frontera. Las fronteras de verdad están en el servidor: el ruleset de `main` y los checks
obligatorios, que cubren el canon y `src/`. Para las rutas del harness, para `verify_corpus.py` y
para integrar un PR no hay ninguna.

## Desviaciones del procedimiento

- El coordinador aplicó los nueve parches con `git apply` sin que `LIBOX_EDITAR_OS=1` estuviera
  activa en los hooks, por orden expresa de Diego (verificaciones 75 y 76).
- Los documentos del tercer revisor no se guardaron con el subcomando `report`, que solo admite los
  tres nombres previstos. Se pasaron por el saneador y se copiaron con su propio nombre.
- La Fase B del tercer revisor examina `main`, no el SHA auditado: no es comparable con los otros
  dos informes y se usa solo para saber qué quedó corregido.

## Estado de H-01 a H-08

Los ejecutó el tercer revisor, salvo H-06, que no tiene control ejecutable. Resultado en su tabla
de cobertura: H-01 y H-05 se comportan como se espera. H-02 encuentra cuatro fuentes con postura
de stack contradictoria en el SHA auditado y dos en `main`. H-07 se cumple por las vías previstas,
pero un script en archivo sobrescribe un informe. H-03, H-04 y H-08 dejan huecos: B3 permite sin
verificador, 14 de 30 escrituras pasan en `main` y 4 de 10 credenciales sintéticas se filtran.

## Qué queda abierto

1. **Decide Diego:** los parches 06 y 10; qué hacer con las formas de integrar que B5 no cubre,
   que solo se cierran en GitHub; el trabajo de octubre sin guardar del checkout principal; y si
   rev9 se trae al repositorio.
2. **Sin relajar ningún control, con parche por escribir:** el fail-open por excepción interna
   (R3-17), el respaldo línea a línea (R3-18), el GET de merge que B5 deniega (R3-19), E4 sobre
   `verify_corpus.py` y `.claude/commands/`, B3 sin verificador (R3-11) y que el CI vigile las
   rutas de E4 (R3-04).
3. **Sin propuesta todavía:** las herramientas MCP, el saneador, las huellas del canon y la
   variable que no llega a los hooks en la app de escritorio.

## Condiciones de cierre

De las cinco de la síntesis provisional:

1. Informe de Codex: no aplica, por decisión de Diego. Lo sustituye el del tercer revisor.
2. `validate` en 0: cumplida.
3. Síntesis definitiva: este documento.
4. Pruebas de los parches en rojo y en verde con su salida: cumplida para los nueve aplicados.
5. Decisión fechada de Diego sobre lo que relaja: **pendiente** para el 06 y el 10.

El run se cierra con esa decisión abierta y se versiona por PR. Este audit no ratifica el stack ni
autoriza cambios en el corpus, despliegues o pagos.
