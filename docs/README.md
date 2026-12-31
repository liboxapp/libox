---
title: Libox — Índice del wiki
status: vigente
tags: [libox, wiki, indice, linea-base]
updated: 2026-12-31
description: Índice del canon del repo, trabajo C1/R0 y reconciliación de documentación recibida en Cowork.
---

# Libox — Wiki del proyecto

Marketplace de sorteos donde terceros verificados publican oportunidades. LIBOX no organiza ni pone premios: cobra comisión sobre la recaudación, idéntica gane quien gane. Mercado inicial: Perú.

## Regla de uso

> **Si un documento no figura en el §1 del Registro Maestro, no rige.**

Empieza por [`linea-base/LIBOX_REGISTRO_MAESTRO_LINEA_BASE_V6.md`](linea-base/LIBOX_REGISTRO_MAESTRO_LINEA_BASE_V6.md).
Los borradores y archivos recibidos en Cowork no adquieren vigencia automáticamente.
Su integración se sigue en [C1](superpowers/specs/c1-l3-v8/estado-c1.md).
Las [decisiones del 04/10](superpowers/specs/c1-l3-v8/decisiones-2026-10-04.md)
registran conservación de Trigger.dev, Auth administrada, mínimo 1,45, auditoría
general y presupuesto. La garantía del sorteo quedó
[sustituida el 27/10](superpowers/specs/c1-l3-v8/decisiones-2026-10-27.md): bajo el
mínimo se cancela. Las
[decisiones del 12/10](superpowers/specs/c1-l3-v8/decisiones-2026-10-12.md) eligen
Render para el backend Go, en lugar de Vercel, y PostgreSQL 17; las
[del 31/12](superpowers/specs/c1-l3-v8/decisiones-2026-12-31.md) llevan también el
frontend a Render. Las
[decisiones del 13/12](superpowers/specs/c1-l3-v8/decisiones-2026-12-13.md) aceptan
1,25× como suelo general en lugar de 1,45, confirman las 17 propuestas técnicas de rev9
y fijan lo técnico de los prototipos de Adrián. Constan en el paquete rev10, emitido ese día.
Las [decisiones del 14/12](superpowers/specs/c1-l3-v8/decisiones-2026-12-14.md) cierran los
433 asuntos técnicos del censo de rev10. Constan en el paquete rev11, que mide 77,2 %. La
[segunda tanda](superpowers/specs/c1-l3-v8/decisiones-2026-12-14-b.md) decide los 211 de
la segunda lectura. Constan en rev12, el último paquete, que mide 76,5 %: no sube la cifra.

## Mapa

| Ruta | Contenido | Cuándo abrirlo |
|---|---|---|
| [`linea-base/`](linea-base/) | **El corpus canónico** (V6): Registro Maestro · LBPF V3 (L0) · Product Strategy V3 (L1) · **PRD MVP V9** · Enterprise V3 (L2) · Especificación Técnica V7 · Matriz de Casos de Uso V1 · Guía de Extensión V1 (L3) · Design System V2 (L4) · VIES V3 · Backlog V3 · Dossier Legal · Evaluación · 2 auditorías | Fuente autoritativa de todo: producto, técnica, plan y marca |
| [`linea-base/ARTEFACTOS/`](linea-base/ARTEFACTOS/) | `libox_schema_L3_V7.sql` (135 tablas, cero errores en PG16) · `libox_openapi_L3_V7.yaml` (16/~30 rutas, incompleto — T-1) · tokens L4 V2 · Backlog xlsx | Migraciones, generación de tipos, implementación de UI |
| [`../verify_corpus.py`](../verify_corpus.py) | Verificador de coherencia, 10 controles. `python3 verify_corpus.py --dir docs/linea-base` | En cada emisión y cada PR que toque el corpus (CD-10: cero fallos) |
| [`operacion/`](operacion/) | Vacío. Destino del futuro Manual de Operación (T-3, 13 SP) | Al redactarlo en R3 |
| [`archive/`](archive/) | **Histórico nulo o superseded** — no se consulta ni se cita (Registro §2) | Solo para trazabilidad |
| [`equipo/`](equipo/) | Cómo trabaja el equipo: [sistema operativo de IA](equipo/sistema-operativo-ia.md) (capas, guards, skills, agentes, orquestación) · [estilo de documentación](equipo/estilo-documentacion.md) · [estándar de interfaz](equipo/estandar-interfaz.md) (normas de las pantallas) · [onboarding](equipo/onboarding.md) · [módulo en turno](equipo/modulo-en-turno.md) (qué se decide y cuándo) · [MVP1 en local](equipo/mvp1-local.md) (levantarlo y probarlo) · [entorno de pruebas](equipo/entorno-de-pruebas.md) (en internet, con clave) · [registro de issues](equipo/registro-de-issues.md) (`BUG-` en Outline) | Al incorporarte, al empezar cada sesión de trabajo documental y cada vez que extiendas la configuración de Claude |
| [Flujo end-to-end rev6](flujos/flujo-end-to-end.md) | ACT-P08: mapa actual y seis recorridos con actores, asientos, gates, excepciones y pruebas pendientes | Antes de diseñar o implementar el flujo del MVP |
| [Worker y privacidad R6-15](desarrollo/controles-servicio-rev6.md) | Parámetros iniciales y controles aprobados de ejecución, alertas, bloqueos y revocación | Antes de configurar o desarrollar el worker y los accesos de entrega |
| [Delivery y evidencia R6-14](flujos/delivery-premios-rev6.md) | Recorrido y modalidades aprobados; transición para servicios/registrables y doble firma registrable | Antes de diseñar o implementar entrega y acreditación |
| [Estados y permisos R6-12](desarrollo/r612-resorteo-estados-permisos.md) | Matriz aprobada de cuatro causas, dos estados nuevos y autorización de ADMIN_LEGAL_COMPLIANCE | Antes de implementar admisión y ejecución del re-sorteo |
| [Catálogo y reservas R6-11](desarrollo/r611-catalogo-plazos-reservas.md) | Definición aprobada de G4, reserva y liberación; valores del PSP pendientes | Antes de configurar o desarrollar RN-103/RN-104 |
| [Plan técnico ACT-R6-13/15/16](desarrollo/plan-correcciones-rev6.md) | Trece reglas y orden de corrección; [worker/privacidad](desarrollo/controles-servicio-rev6.md); [anexo y manifiesto](desarrollo/alcance-entrega-tecnica-rev6.md) | Antes de preparar desarrollo de los controles rev6 |
| [Evaluación contable para Adrián](desarrollo/r608-accounting-review-adrian.md) | ACT-R6-08: problema T-05/T-19, alternativas y casos para análisis independiente de su agente IA | Antes de decidir el modelo contable y actualizar el contrato |
| [Pruebas pendientes Rev6](desarrollo/pruebas-pendientes-rev6.md) | ACT-R6-10: importes y doble firma T-14; ACT-P08: seis recorridos completos. Todas las pruebas pendientes | Antes de implementar o verificar los controles y el flujo |
| [`glosario.md`](glosario.md) · [`flujos/`](flujos/) · [`superpowers/`](superpowers/) | Documentos de trabajo, no normativos (glosario, flujos, specs y planes aprobados) | Consulta |
| [Estado C1](superpowers/specs/c1-l3-v8/estado-c1.md) · [reconciliación Cowork](superpowers/specs/c1-l3-v8/reconciliacion-linea-base.md) · [plan](superpowers/plans/2026-09-30-r0-c1.md) | Acuerdos conservados, candidato L3/API y nuevos pendientes de viabilidad/garantía, contratos y backlog | Trabajo activo antes de C2 |

## Precedencia ante conflicto

```
L0   sobre todo
L2   sobre L4 en materia de reglas
L3   sobre L4 en materia técnica
VIES sobre L4 en identidad de marca
```

## Versionado del corpus

V1 → V2 → V3, sin subversiones. Toda emisión: `verify_corpus.py` con cero fallos (CD-10) + alta en `BASELINE` y en Registro §1 + clasificación (CD-11), en el mismo acto. **La línea base está congelada** — hallazgos al backlog de cambio (CD-07); solo rompe el congelamiento lo que impida construir o exponga a riesgo legal/patrimonial.

## Espejo en Outline

La colección **Libox — Negocio** (liboxapp.getoutline.com) contiene el espejo navegable del corpus ("LIBOX — Línea Base documental"), la capa operativa de negocio (00–21) y el registro vivo de asunciones y cambios (doc 20: ASS-\*/CHANGE-\*). **Para el corpus, la fuente canónica es este repo**; se edita aquí vía PR y se republica el espejo.

El espejo automático del wiki (`outline-sync`) se retiró el 2026-12-13: no sincronizaba desde agosto. Las páginas de Outline que conservan el aviso «Mirror de solo lectura» son históricas. Detalle en [dependencias del harness](equipo/dependencias-harness.md#espejo-de-outline-retirado).

## Pendientes de trabajo y operación

1. **Dictamen legal L-01** — el Dossier está listo; falta encargarlo. Bloquea operar.
2. **F0: veinte conversaciones con organizadores** — cero a la fecha. Valida la hipótesis central.
3. **C1/C2 documental:** integrar acuerdos C1 y deltas Cowork; resolver identidad de emisión, controles críticos humanos, contrato comprador y backlog. OpenAPI C1 tiene 93 operaciones en borrador; el conteo no acredita el flujo real.
4. Diseño de 41/62 superficies — bloquea frontend.
5. Arte maestro de marca (VIES Anexo A).
6. Manual de operación (13 SP).
7. **ASS-001** (custodia) sigue abierta antes de dinero real. Backend Go y frontend TypeScript/Next.js por D-10 y la [decisión posterior del 02/10](superpowers/specs/2026-10-02-stack-go-frontend-ts.md); adaptación, emisión y levantamiento del freeze pendientes según [programa R0](superpowers/specs/2026-09-25-habilitar-r0-design.md).
