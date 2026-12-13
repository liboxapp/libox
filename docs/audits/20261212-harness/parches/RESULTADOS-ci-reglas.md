---
title: Resultados paso a paso — parches de CI y reglas (07 a 10)
status: borrador
tags: [auditoria, run, harness, parches]
updated: 2026-12-12
description: Salidas en rojo y en verde de cada paso de la serie de CI y reglas, escritas por el agente que la preparó.
---

# Resultados · parches de CI y reglas de agentes (auditoría 20261212-harness)

Commit auditado: `1e92f613644a2486e2af1826ccd7cbefb502125a`. Python 3.9.6, solo biblioteca estándar.

## Aviso de método: guard E4 y árbol sin `.git`

El guard `guard_edit.py` (E4, «OS protegido») bloqueó las ediciones en
`scripts/ci/` dentro del clon: `guard_paths.candidates` ancla la ruta en
cualquier repositorio git, el clon incluido. No lo esquivé dentro del clon (ni
`git apply`, ni copias por shell, ni la válvula `LIBOX_EDITAR_OS=1`). Trabajé en
una exportación del commit auditado **sin `.git`** (`git archive`), dentro de la
carpeta de salida:

- `arbol/`: árbol de trabajo.
- `instantaneas/s-auditado`, `s-base`, `s-08`, `s-07`, `s-09`, `s-10`: una por paso.
  Hacen de commits locales.
- `herramientas/h.py`, `base.py`, `e2e.py`: exportación, diffs, suites y la prueba de punta a punta.
- `salidas/*.log`: salidas íntegras de las pruebas.

El clon `clon-h2` sigue intacto: está limpio y en el commit auditado, y solo se
usó para leer (`git archive` y `git ls-files` del script del paso 07). Los diffs
usan rutas `a/` y `b/` desde la raíz del repositorio. Las líneas `index` no
corresponden a blobs del repositorio, y `git apply` no las usa.

Orden de construcción: 08 (rojo) → base → 08 (verde) → 07 → 09 → 10. Los pasos
07 y 08 tocan archivos disjuntos, así que la serie se aplica en el orden
numérico pedido; lo confirma la comprobación de punta a punta.

## Paso 0 · Base (`00-base.diff`, solo de referencia)

**Revisión 2.** El coordinador retiró `concurrency` de su PR. La serie se rehízo
sobre esta base nueva con `herramientas/rehacer.py`. Las instantáneas de la
primera versión quedan en `instantaneas-v1/`.

- Ocho `runs-on: ubuntu-latest` pasan a `ubuntu-24.04`: commitlint 1, docs 2,
  outline-sync 2, protected-paths 1, release-please 1 y verify-corpus 1.
- `outline-sync.yml` no lleva bloque `concurrency` en ningún nivel.
- Las suites siguen en verde (77/21/20).

## 07 · Cobertura del espejo de Outline antes de integrar (`07-check-outline-map.diff`)

**Clasificación: endurece.** Ahora falla en el PR y detecta las claves muertas.

**Qué cambia**

- Nuevo `scripts/ci/check_outline_map.py [raíz]`. Lee `scripts/outline-map.json`
  y `scripts/outline-ignore.txt` y obtiene los `.md` versionados bajo `docs/` con
  `git ls-files -z -- docs`. Emite una línea `::error file=…::…` en cada uno de estos casos:
  - (a) un `.md` que no está mapeado ni ignorado;
  - (b) una clave del mapa que no existe como archivo.

  La semántica del ignore no cambia: una línea que termina en `/` es un prefijo,
  el resto es una ruta exacta, y se saltan las líneas vacías y las que empiezan
  por `#`. Códigos de salida:
  - 0: OK;
  - 1: hay casos;
  - 2: falla cerrado (falta el mapa, el JSON no es válido o no hay repositorio git).

  Escapa las propiedades y el mensaje del comando de Actions (`%`, `\r`, `\n`, `:`, `,`),
  porque un nombre con salto de línea no debe inyectar otros comandos.
- `outline-sync.yml`:
  - Añade `pull_request` con los mismos `paths` que `push`.
  - `check-map` ejecuta `python3 scripts/ci/check_outline_map.py .` y no usa secretos.
  - `sync` mantiene `needs: check-map` y añade
    `if: github.event_name == 'push' || github.event_name == 'workflow_dispatch'`.
  - Las actions siguen fijadas por SHA, con `permissions: contents: read` y `ubuntu-24.04`.

**Decisiones discutibles**

1. **Sin `concurrency`.** Este paso no añade ni mueve ningún bloque `concurrency`.
2. **Dilema para Diego, sin aplicar:**
   - **Sin `concurrency`** (estado tras la serie): dos pushes seguidos a `main`
     lanzan dos `sync` en paralelo. Pueden escribir en Outline fuera de orden, y
     un documento tocado en ambos pushes puede quedar con la versión anterior.
   - **Con `concurrency`** (`cancel-in-progress: false`): GitHub serializa los
     `sync`, pero cancela el *pendiente* cuando llega otro. Mientras el sync sea
     incremental (`HEAD^..HEAD`), los documentos de ese push intermedio no se
     replican hasta otro cambio o un `workflow_dispatch`.
   - Una salida sería un sync incremental desde el último SHA replicado, o un
     resync completo. Así la cancelación del pendiente no perdería cambios.
     Queda fuera de esta serie.
3. `check-map` sigue usando el `python3` del runner, sin `setup-python`, como antes.
4. No añadí `scripts/ci/check_outline_map.py` a los `paths`, para respetar «mismos
   `paths`». Sus pruebas corren en `hooks.yml`, que ya ejecuta `scripts/ci/tests`.
5. «Clave muerta» significa que no existe como archivo en el árbol del checkout.
   No exijo que esté versionada ni que esté fuera de las rutas ignoradas.

**Pruebas añadidas** (`scripts/ci/tests/test_outline_map.py`: 14, con repositorios git temporales)

- Documento mapeado.
- Ignorado por prefijo, con subcarpetas.
- El prefijo exige la `/` final.
- Ignorado exacto.
- La regla exacta no cubre las rutas hermanas.
- Documento sin mapear: falla.
- Clave muerta: falla.
- Sin mapear y claves muertas, informados juntos.
- Comentarios (también los indentados) y líneas vacías.
- Solo cuentan los `.md` versionados bajo `docs/`.
- Un nombre con salto de línea no inyecta comandos.
- Falta el mapa: 2.
- JSON no válido: 2.
- Sin repositorio git: 2.

**Rojo** (`salidas/07-rojo.log`):

```text
AssertionError: False is not true : Falta implementar check_outline_map.py
Ran 14 tests in 0.169s
FAILED (failures=14)
```

**Verde** (`salidas/07-verde.log`): `Ran 14 tests … OK`.

**Suites:** hooks 77 OK, ci 36 OK y audit 20 OK.

**Salida sobre el árbol real del clon** (`salidas/07-arbol-real.log`, código 1):
10 documentos sin mapear y 12 claves muertas.

```text
::error file=docs/desarrollo/alcance-entrega-tecnica-rev6.md::… no está en scripts/outline-map.json ni en scripts/outline-ignore.txt: mapéalo (crea antes el doc en Outline) o ignóralo explícitamente
::error file=docs/desarrollo/controles-servicio-rev6.md::… (ídem)
::error file=docs/desarrollo/plan-correcciones-rev6.md::…
::error file=docs/desarrollo/pruebas-pendientes-rev6.md::…
::error file=docs/desarrollo/r608-accounting-review-adrian.md::…
::error file=docs/desarrollo/r611-catalogo-plazos-reservas.md::…
::error file=docs/desarrollo/r612-resorteo-estados-permisos.md::…
::error file=docs/flujos/delivery-premios-rev6.md::…
::error file=docs/flujos/recorridos-financieros-rev6.md::…
::error file=docs/flujos/recorridos-premios-rev6.md::…
::error file=docs/benchmark-stack.md::… clave de scripts/outline-map.json sin archivo: remapéala a la ruta actual o retírala del mapa
::error file=docs/compliance-peru.md::… (ídem)
::error file=docs/decisions/README.md::…
::error file=docs/decisions/Z1-custodia-del-dinero.md::…
::error file=docs/decisions/Z2-eleccion-psp.md::…
::error file=docs/decisions/Z3-tipo-de-organizador.md::…
::error file=docs/decisions/Z4-tipos-de-sorteo.md::…
::error file=docs/decisions/Z5-t8-live.md::…
::error file=docs/decisions/Z6-stack-tecnologico.md::…
::error file=docs/decisions/Z7-versionamiento.md::…
::error file=docs/decisions/Z8-roles-memoria-contexto.md::…
::error file=docs/plans/libox-plan.md::…
```

**Advertencia:** tras aplicar este paso, `check-map` fallará en todo PR que toque
`docs/**/*.md` o los archivos del mapa, hasta que Diego sanee el mapa. El paso no
cambia `outline-map.json` ni `outline-ignore.txt`. Para cada caso, Diego decide
entre dos salidas:

- **Mapear:**
  - Documento sin mapear: crear el documento en Outline (skill
    `libox-outline-sync`) y registrar su ID en el mapa.
  - Clave muerta: cambiar la clave a la ruta actual del documento, por ejemplo
    la de `docs/archive/…`, conservando el ID de Outline. Cambiar el mapa
    dispara un resync completo.
- **Ignorar o retirar:**
  - Documento sin mapear: listarlo en `outline-ignore.txt`, por ruta exacta o
    por prefijo (`docs/desarrollo/`).
  - Clave muerta: quitarla del mapa. El documento de Outline queda huérfano, sin
    actualizaciones.

## 08 · Ningún workflow usa una imagen flotante (`08-prueba-runners.diff`)

**Clasificación: endurece.** El diff solo trae la prueba.

**Qué cambia:** `test_workflows_pin_runner_images` en `scripts/ci/tests/test_ci_policies.py`,
dentro de una clase nueva, `WorkflowPolicyTests`, porque no necesita el `setUp`
git de `PolicyTests`.

- Recorre `.github/workflows/*.yml` y exige que cada `runs-on` coincida
  exactamente con `^ubuntu-\d{2}\.\d{2}$`. Admite comillas y un comentario al
  final.
- Usa un `subTest` por línea, así que se informa cada caso.
- Falla cerrado si no hay workflows. Un `runs-on` multilínea (valor vacío), una
  expresión `${{ }}` o una matriz también fallan.

Decisión discutible: no se aceptan otras familias de runner (macOS, Windows). Si
se añaden algún día, habrá que ampliar el patrón.

**Rojo sobre el commit auditado** (`salidas/08-rojo.log`):

```text
FAIL: … (workflow='commitlint.yml', line=12)
FAIL: … (workflow='docs.yml', line=19)
FAIL: … (workflow='docs.yml', line=27)
FAIL: … (workflow='outline-sync.yml', line=19)
FAIL: … (workflow='outline-sync.yml', line=44)
FAIL: … (workflow='protected-paths.yml', line=15)
FAIL: … (workflow='release-please.yml', line=13)
FAIL: … (workflow='verify-corpus.yml', line=17)
Ran 1 test
FAILED (failures=8)
```

**Verde sobre la base** (`salidas/08-verde.log`): `Ran 1 test … OK`.

**Suites con la base y el 08:** hooks 77 OK, ci 22 OK y audit 20 OK.

## 09 · Reglas y agentes: alcance declarado (`09-reglas-y-agentes.diff`)

**Clasificación: endurece**, solo texto. Ningún frontmatter cambia.

- `.claude/rules/zonas-sin-ia.md`: párrafo nuevo antes del de CODEOWNERS. El
  código de las zonas que un agente publique por otro canal (Outline, chat,
  adjuntos), aunque se presente como parche de referencia o prototipo, es
  insumo no integrable y no se copia ni se adapta. Salvo la excepción acotada,
  lo escribe a mano su dueño, y el PR declara la autoría y el origen. La lista de
  zonas, la excepción del 13/10 y la suspensión no cambian.
  - Decisión discutible: añadí «Salvo la excepción acotada de abajo» para no
    contradecir la excepción del 13/10, que permite a Claude redactar ese
    código bajo confirmación de Diego.
- `.claude/agents/revisor-pr.md`: punto 7. Si el diff toca SQL o código de las
  zonas, el cuerpo del PR debe declarar autoría humana y origen. Si falta la
  declaración o el código procede de un parche publicado por un agente, el
  revisor marca `CAMBIOS`.
- `.claude/agents/auditor-corpus.md`: párrafo de alcance.
  - `verify_corpus.py` cubre `docs/linea-base` (Registro Maestro V6), no los
    paquetes `LIBOX_LINEA_BASE_INTEGRADA_revN`.
  - Para auditar un paquete, se usa el verificador que viaja dentro de él, que
    necesita `openpyxl` para leer el Backlog.
  - El informe debe indicar qué verificador se ejecutó y sobre qué árbol.
- `.claude/skills/outline-skills/SKILL.md`: nota en «Resultados y errores». En
  `outline-kb-cli` 0.1.5, la vista previa de los comentarios (`dataPreview`)
  llega cortada a unos 500 caracteres aunque se pida más con `--max-text-chars`.
  Si un comentario llega cortado, se registra como «no comprobado
  íntegramente», se pide el texto completo a su autor y no se completa por
  inferencia. La allowlist y la prohibición de `--raw` no cambian.
  - El dato es del coordinador (12/12): `dataPreview` llega con 501 caracteres
    en `comments list` y `comments info` aunque se pidan 400.000. Yo no lo
    verifiqué porque no tengo red.

**Suites:** hooks 77 OK, ci 36 OK y audit 20 OK.

## 10 · RELAJA · Lectura de comentarios de Outline (`10-RELAJA-outline-comentarios.diff`)

**Clasificación: relaja** (amplía la allowlist). Es opcional; decide Diego.

- El frontmatter `allowed-tools` añade `Bash(outline-cli comments list *)` y
  `Bash(outline-cli comments info *)`, con la misma forma que `documents list *`
  e `info *`. La `description` añade «comentarios».
- El bloque de operaciones permitidas añade
  `outline-cli comments list --document-id 'document-id' --limit 25` y
  `outline-cli comments info --id 'comment-id' --max-text-chars 4000`.
- La redacción general no cambia: argumentos literales citados y sin `--raw`.
- Los subcomandos y flags existen en la CLI local (`comments list --document-id`
  y `comments info --id`, ambos con `--raw` y `--max-text-chars`).
- Matiz: al igual que los patrones actuales, `comments list *` también
  emparejaría `--raw`. La prohibición de `--raw` es instrucción, no permiso
  técnico, igual que hoy para `documents info *`.

**Suites:** hooks 77 OK, ci 36 OK y audit 20 OK.

## Recuentos

| Punto | hooks | ci | audit |
|---|---|---|---|
| Inicial (auditado) | 77 OK | 21 OK | 20 OK |
| Base | 77 OK | 21 OK | 20 OK |
| Base + 08 | 77 OK | 22 OK | 20 OK |
| + 07 | 77 OK | 36 OK | 20 OK |
| + 09 | 77 OK | 36 OK | 20 OK |
| + 10 | 77 OK | 36 OK | 20 OK |

Los avisos «guard_bash no pudo verificar; permite por política fail-open» de
la suite de hooks ya existían: aparecen igual en la ejecución inicial.

## Comprobación de punta a punta (`herramientas/e2e.py`, `salidas/e2e.log`)

1. Comprueba que el clon está limpio y en `1e92f613…`.
2. Exporta el commit auditado a `e2e/`.
3. Aplica con `git apply` `00`, `07`, `08`, `09` y `10`, en ese orden.
4. Ejecuta las tres suites.
5. Compara el resultado con la última instantánea.

```text
clon limpio
1e92f613644a2486e2af1826ccd7cbefb502125a
00-base.diff código 0
07-check-outline-map.diff código 0
08-prueba-runners.diff código 0
09-reglas-y-agentes.diff código 0
10-RELAJA-outline-comentarios.diff código 0
scripts/hooks/tests: Ran 77 tests | OK
scripts/ci/tests: Ran 36 tests | OK
scripts/audit/tests: Ran 20 tests | OK
```

Única diferencia con `s-10`: `.agents/skills/libox-system-design-audit` es un
symlink en el repositorio, y las instantáneas lo copiaron como carpeta. Ningún
diff toca esa ruta.

**Orden para aplicar la serie** desde la raíz del repositorio, en una rama que ya
contenga la base (el PR del coordinador):

```bash
P=/private/tmp/claude-501/s/827608475446/scratchpad/parches/ci-reglas
git apply "$P/07-check-outline-map.diff" "$P/08-prueba-runners.diff" "$P/09-reglas-y-agentes.diff"
# Opcional, decide Diego:
git apply "$P/10-RELAJA-outline-comentarios.diff"
```

Sin la base, aplicar antes `00-base.diff`. Estas rutas tocan el OS
(`scripts/ci/`, `.claude/`), así que aplicarlas requiere la válvula E4 de Diego
(`LIBOX_EDITAR_OS=1`) o hacerlo él mismo.
