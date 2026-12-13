---
title: El parche 07 queda sin objeto — el espejo de Outline se retira
status: borrador
tags: [auditoria, run, harness, ci]
updated: 2026-12-13
description: Diego decidió retirar el espejo automático hacia Outline; el parche 07 comprobaba su mapa y ya no debe aplicarse. El 13 retira la skill.
---

# El parche 07 queda sin objeto

Complementa a [README.md](README.md), que no puede editarse porque E5 protege los informes ya
guardados. Al aplicar los parches, **salta el 07**: la orden del README lo incluye.

## Por qué

El parche 07 llevaba a los PR la comprobación de que todo documento de `docs/` estuviera en
`scripts/outline-map.json` o excluido, y rechazaba las claves sin archivo. Diego decidió el
2026-12-13 retirar el espejo, y
[liboxapp/libox#50](https://github.com/liboxapp/libox/pull/50) quita el workflow, el mapa, el
script y la lista de exclusiones. Sin mapa no hay nada que comprobar.

Lo que se encontró, en las verificaciones 55 a 68 de [checks.md](../checks.md):

- El espejo no escribía contenido desde el 2026-08-31.
- Diez de sus catorce páginas de destino estaban archivadas en Outline desde el 2026-10-14.
- Su comprobación fallaba en `main` desde el 2026-10-22.

## Qué aplicar en su lugar

[13-retirar-skill-del-espejo.diff](13-retirar-skill-del-espejo.diff) borra la skill
`libox-outline-sync` y cambia el paso 9 de `libox-versionar-doc`, que la invocaba. Toca
`.claude/skills/`, que E4 protege, así que lo aplica Diego. Es independiente de los demás.

```bash
git apply docs/audits/20261212-harness/parches/13-retirar-skill-del-espejo.diff
```

## Lo que queda fuera del repositorio

Cuatro páginas de Outline siguen visibles con el aviso «Mirror de solo lectura», que remite a
rutas que ya no existen: «Compliance Perú», «Índice de decisiones (ADRs)», Z.7 y Z.8. Qué
hacer con ellas lo decide Diego.
