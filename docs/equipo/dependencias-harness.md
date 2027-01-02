---
title: Dependencias fijadas del harness
status: vigente
tags: [harness, dependencias, seguridad]
updated: 2027-01-01
description: Versiones y evidencia de procedencia para actions, imagen del runner, política de eventos, Outline CLI y context-mode; límites y actualización.
---

# Dependencias fijadas del harness

A5 del [programa R0](../superpowers/specs/2026-09-25-habilitar-r0-design.md).
Verificación de origen del 2026-09-29: API pública de GitHub
`GET /repos/{owner}/{repo}/commits/{tag}` y JSON oficial de PyPI.
Las cinco actions en `node24` se verificaron de nuevo el 2026-12-13, con el mismo método.
`setup-go` se añadió y verificó el 2026-12-27, para el check `app`; se publicó el 2026-11-17.
Los tags de la tabla son contexto; los workflows ejecutan los SHA completos.
El runtime es el campo `runs.using` del `action.yml` de cada commit.

| Dependencia | Ref consultada | Commit fijado | Runtime |
|---|---|---|---|
| [actions/checkout](https://api.github.com/repos/actions/checkout/commits/v7.0.1) | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` | `node24` |
| [actions/setup-python](https://api.github.com/repos/actions/setup-python/commits/v7.1.0) | v7.1.0 | `6d4fd22b20465ccc0f7354476588e8df7c9ca0e0` | `node24` |
| [actions/setup-node](https://api.github.com/repos/actions/setup-node/commits/v7.1.0) | v7.1.0 | `949feb2413d6458794dcd2491c4babbbce0c15c1` | `node24` |
| [actions/setup-go](https://api.github.com/repos/actions/setup-go/commits/v7.1.0) | v7.1.0 | `d8cbb8045d7f43706b9177cceb36c1f91a6644d5` | `node24` |
| [wagoid/commitlint-github-action](https://api.github.com/repos/wagoid/commitlint-github-action/commits/v6) | v6 | `b948419dd99f3fd78a6548d48f94e3df7f6bf3ed` | `docker` |
| [DavidAnson/markdownlint-cli2-action](https://api.github.com/repos/DavidAnson/markdownlint-cli2-action/commits/v23.2.0) | v23.2.0 | `ded1f9488f68a970bc66ea5619e13e9b52e601cd` | `node24` |
| [lycheeverse/lychee-action](https://api.github.com/repos/lycheeverse/lychee-action/commits/v2) | v2 | `e7477775783ea5526144ba13e8db5eec57747ce8` | `composite` |
| [googleapis/release-please-action](https://api.github.com/repos/googleapis/release-please-action/commits/v5.0.0) | v5.0.0 | `45996ed1f6d02564a971a2fa1b5860e934307cf7` | `node24` |
| [mksglu/context-mode](https://api.github.com/repos/mksglu/context-mode/commits/v1.0.169) | v1.0.169 | `589d8214d56740a28b5f7bf63167743d586b0b40` | no aplica |

## Subida a Node.js 24

El 2026-12-13 se subieron las cinco actions que corrían en Node.js 20, que GitHub da por
obsoleto y ya ejecutaba forzado en Node.js 24. Criterio de esta subida: la versión publicada
más reciente con al menos dos semanas, salvo donde subir más cambia el comportamiento.

- `markdownlint-cli2-action` queda en v23.2.0, la primera línea en `node24`. Trae
  markdownlint 0.40.0, frente a la 0.34.0 que usaba el CI. La v25.1.0 trae la 0.42.2.
- `release-please-action` va a v5.0.0, de abril, y no a v5.0.2, publicada cuatro días antes.
  Solo corre al integrar en `main`: ningún PR la ejercita.
- `setup-node` va a v7.1.0 y no a v7.2.0, publicada once días antes.

Cambios incompatibles revisados y sin efecto aquí:

- `checkout` v6 guarda las credenciales en un archivo aparte, y v7 bloquea el checkout de
  PR de forks en `pull_request_target`. `protected-paths` hace checkout de la base.
- `setup-node` v5 activa una caché automática si `package.json` declara `packageManager`.
  No lo declara.
- `setup-python` v7 retira la entrada `pip-install`, que no se usa.

## Outline CLI

`outline-kb-cli==0.1.5`, verificado en
[PyPI oficial](https://pypi.org/pypi/outline-kb-cli/0.1.5/json).
El wheel `outline_kb_cli-0.1.5-py3-none-any.whl` declara SHA-256
`6b7f4eda510d9096abc243f4d1eaf2bcb87d203db130f6ad64450a00bb6eba05`.
Se inspeccionó el parser del wheel para las consultas de la skill.
Hoy solo se usa en local, con la skill de lectura. El CI la instalaba para el espejo
automático hacia Outline, retirado el 2026-12-13. El digest usa solo biblioteca estándar
de Python.

## Espejo de Outline, retirado

El workflow `outline-sync` copiaba a Outline los documentos de `docs/` listados en un mapa.
Se retiró el 2026-12-13 con su mapa, su script y su lista de exclusiones. No escribía
contenido desde el 2026-08-31, diez de sus catorce páginas de destino estaban archivadas
desde el 2026-10-14 y su comprobación fallaba desde el 2026-10-22 en cada integración que
tocaba `docs/`. Todo sigue en el historial de git. El CI ya no usa el secreto
`OUTLINE_API_KEY`.

## Imagen del runner

Todos los trabajos usan `runs-on: ubuntu-24.04`. Una etiqueta flotante cambia sin aviso:
el 2026-11-27 `ubuntu-latest` pasó a Ubuntu 26.04, que no trae Python 3.9, y `hooks.yml`
falló en `test (3.9)`. Ese día se fijó `hooks.yml`; el 2026-12-12, los otros ocho trabajos
(`commitlint`, `docs` ×2, `outline-sync` ×2, `verify-corpus`, `protected-paths` y
`release-please`). Los dos de `outline-sync` salieron con el espejo el 2026-12-13.
Subir de imagen es un cambio deliberado, por PR, con el CI en verde.

## Política de eventos de Actions

`protected-paths.yml` usa `pull_request_target` y produce dos de los nueve checks que exige
el ruleset de `main`: `protected-paths` y `commit-policy`. Desde el 2026-12-02 GitHub
[bloquea por defecto ese evento](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)
en repositorios públicos. El workflow dejó de arrancar (`startup_failure`), los dos checks
no informaban y ningún PR podía integrarse.

El 2026-12-13 se creó en el repositorio la política de Actions 31075, «Permitir
pull_request_target en protected-paths»: activa, limitada a
`.github/workflows/protected-paths.yml` y con `pull_request_target` como único evento
permitido. Vive en los ajustes de GitHub (Settings, Actions, Policies), no en el árbol.
Se consulta con `gh api repos/liboxapp/libox/actions/policies`.

Si se borra o se desactiva, vuelve el bloqueo y la señal engaña: los otros siete checks siguen
en verde y el PR queda bloqueado sin ningún fallo visible. La política es segura mientras ese
workflow no ejecute contenido del PR: hoy corre código de la base, con token de lectura y sin
secretos. Cualquier cambio a ese archivo se revisa con ese criterio.

`pull_request_target` ejecuta siempre la versión de `main`. Un PR que cambia
`protected-paths.yml` no prueba su propio cambio: sus dos checks corren con el archivo
anterior. Si el cambio rompe el workflow, bloquea todos los PR, incluido el que lo arregle, y
hay que retirar temporalmente esos dos contextos del ruleset. Por eso un cambio a ese archivo
se revisa por lectura y se comprueba en el primer PR posterior a integrarlo.

Un check obligatorio que no arranca no cuenta como fallo: el PR aparece con el resto en verde
y bloqueado. Tras abrir un PR conviene comparar sus checks con los nueve del ruleset, que se
leen con `gh api repos/liboxapp/libox/rules/branches/main`.

## Checks en la cola de integración

Los nueve checks obligatorios responden también al evento `merge_group`, que GitHub emite cuando un
PR entra en una cola de integración (merge queue). Sin él, el check no llega y la cola no integra
nada. Que los workflows estén preparados no significa que la cola esté activada: eso se ve en la
regla de `main`, con `gh api repos/liboxapp/libox/rules/branches/main`.

`protected-paths` y `commit-policy` salen en la cola de `merge-queue-policy.yml`, porque la política
31075 no deja que `protected-paths.yml` arranque con otro evento. Ese workflow corre con la versión
que lleva el propio grupo, así que no es la barrera: la barrera es el check del PR, que usa la versión
de `main`, solo acepta PR contra `main` y que GitHub exige en verde para entrar en la cola. El de la cola repite la política, con los
guiones de `main`, sobre los commits ya rebasados. Hace falta: si `main` movió un documento a una ruta
reservada, el rebase lleva allí el cambio de un PR que solo tocaba el documento.

Para que esa barrera aguante, `protected-paths` mira también cada commit de los PR de otras cuentas y
no les admite merges. Un PR que cambia código y lo deshace queda limpio en el resultado, pero `main`
recibe sus commits uno a uno y, sobre un `main` que avanzó, pueden reescribir una ruta reservada,
incluido ese workflow.

La cola tiene que llevar marcada «Only merge non-failing pull requests» (`ALLGREEN`). Sin ella basta
con que pase el último PR del grupo, y uno rechazado entraría delante de otro bueno. Y al activarla no
puede quedar abierto un PR de otra cuenta con los checks pasados antes de este cambio.

El PR y su base se leen del nombre de la rama del grupo, `gh-readonly-queue/main/pr-<número>-<sha>`.
GitHub solo documenta el prefijo. Si cambia el resto, los dos checks fallan y la cola se detiene.

Un check obligatorio nuevo tiene que llevar `merge_group` desde el primer día.

## Marketplace de terceros

La [referencia oficial de Claude Code](https://code.claude.com/docs/en/plugins/marketplace-reference)
distingue catálogo y plugin: el catálogo git acepta `ref` (rama/tag), y el plugin
GitHub acepta `sha`. No añadir un campo `sha` no soportado al catálogo.
El catálogo `settings` permite declarar el plugin GitHub con el SHA anterior,
sin depender de un tag mutable. La versión del manifest verificada es `1.0.169`.
La configuración compartida no reemplaza automáticamente cachés personales ya
instaladas: comprobar el plugin resuelto al actualizar cada entorno.

## Actualización y límites

Actualizar deliberadamente: comprobar origen y manifest, revisar cambios,
actualizar SHA o versión y esta evidencia, ejecutar las pruebas de hooks y CI.
Los pins reducen cambios remotos silenciosos; no certifican el comportamiento
interno de una action, sus descargas, sus dependencias o el proveedor.

El digest aplica un presupuesto total de seis segundos a sus subprocessos, no
hace `fetch` y usa referencias locales potencialmente desactualizadas. Serializa
PR, autores, ramas y asuntos como registros JSON `DATA` acotados; neutraliza
controles, saltos y delimitadores Markdown/HTML. Ningún texto remoto se convierte
en comando. Esto reduce inyección de formato, pero no garantiza que un modelo
ignore semánticamente toda instrucción maliciosa: los registros se marcan como
datos no confiables y no otorgan autoridad.

La skill de Outline es solo lectura. Registrar hallazgos requiere una solicitud
explícita de escritura externa; esa solicitud ya autoriza el registro descrito.
No reactiva la revisión humana de desarrollo suspendida.
