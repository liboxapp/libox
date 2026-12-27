---
name: libox-registrar-issue
description: Registra un fallo del software en Outline como BUG-nnn, con descripción, pruebas y cómo se arregló, o actualiza uno existente. Úsalo al confirmar un fallo de Libox, al corregirlo, o cuando el usuario pida registrar un issue, un bug o un error.
---

# Registrar un issue

Entrada: `$ARGUMENTS` = descripción del fallo o identificador `BUG-nnn` que actualizar.

La regla (cuándo, estados, importancia y límites) está en `docs/equipo/registro-de-issues.md`: léela
primero. Diego autorizó el 2026-12-26 escribir en este registro sin preguntar cada vez.

Índice en Outline: «Registro de issues (BUG)», id `a9877ec4-0161-4083-800c-b57089cd7863`.

## Registrar uno nuevo

1. **Confirma el fallo:** reprodúcelo o ten su salida. Si no puedes, dilo en el issue.
2. **Lee el índice** con el conector de Outline. Si el fallo ya está, actualízalo. Si no, toma el
   número siguiente al más alto.
3. **Crea el documento** debajo del índice (`create_document` con `parentDocumentId`), con el título
   `BUG-nnn · qué falla`:

   ```markdown
   | Estado | Importancia | Dónde | Lo encontró | Fecha |
   |---|---|---|---|---|
   | Abierto | Media | módulo · pantalla | quién | DD/MM/AAAA |

   ## Descripción

   Qué pasa, en una o dos frases.

   **Cómo se reproduce**

   1. Paso.

   **Qué pasa:** …

   **Qué debería pasar:** …

   ## Pruebas

   ![BUG-nnn](dirección del adjunto)

   ## Cómo se arregló

   Pendiente.

   **Causa:** si se conoce.
   ```

4. **Sube las capturas** después de mirarlas: `create_attachment` devuelve la orden `curl` para enviar
   el archivo y la dirección que va en el documento. `outline-cli attachments upload` falla con un 400.
5. **Añade la fila al índice** con un parche (`editMode: "patch"`), sin reescribir la página. Vuelve a
   leerlo: si otra sesión tomó el mismo número, cambia el tuyo.

## Actualizar uno

1. Rellena «Cómo se arregló»: la causa, el cambio (commit o PR) y cómo se comprobó.
2. Cambia el estado en el documento **y** en el índice.
3. Usa «Resuelto» solo si repetiste los pasos después del cambio, o hay una prueba que falla sin él.

## Al terminar

Lee lo publicado y devuelve el identificador, el estado y el enlace.
