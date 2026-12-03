# Informe: etiquetas visibles en tarjetas Kanban

## Alcance e implementación

Las tarjetas muestran las etiquetas asignadas en un grupo inmediatamente debajo del título. El grupo usa las clases de badge existentes, conserva cada nombre y color individual, permite ajustar el texto largo en varias líneas y se adapta a ambos temas. Las etiquetas ya no se repiten en «Más información». Si una tarjeta no tiene etiquetas, no se renderiza el grupo. La generación continúa escapando los nombres con `PSA.escapeHtml()`.

El contraste de texto del color de etiqueta ahora se calcula con luminancia relativa sRGB y se elige entre blanco y negro para maximizar el contraste. Así, la relación alcanza al menos 4.5:1 incluso para colores intermedios, tanto en tema claro como oscuro; el tema no reemplaza el color configurado.

## Archivos y funciones

- `js/tableros.js`: `_tarjetaHTML` muestra el grupo bajo el título y deja en «Más información» solo fecha de inicio y estados secundarios. `_claseColor` conserva el color de fondo y elige el color de texto por contraste relativo.
- `css/styles.css`: agrega espaciado al grupo de etiquetas permanente, reutilizando el ajuste de línea de `.work-badges` y `.work-badge`.
- `tests/tableros.browser.js`: adapta la prueba de tarjeta sin etiquetas y agrega `probarEtiquetasVisiblesTarjetas`.
- `docs/cambios.md`: registra el cambio.
- `docs/etiquetas-visibles-kanban.md`: este informe.

## Base de datos

No se modificó el esquema SQLite, las migraciones, las relaciones ni la persistencia. Tampoco se abrió ni modificó `db/vertex.db`. La reapertura de relaciones de etiquetas sigue cubierta por `tests/db.test.cjs`, que utiliza SQLite sintético.

## Pruebas ejecutadas

- `node --check js\tableros.js`: aprobado.
- `node --check tests\tableros.browser.js`: aprobado.
- `node --test tests\db.test.cjs`: **110 aprobadas, 0 fallidas**. Incluye asignación de etiquetas y su persistencia tras crear otra instancia sobre los bytes SQLite confirmados.
- `git diff --check`: aprobado.
- En Chromium, usando el servidor local de pruebas y la base aislada/sintética:
  - `probarEtiquetasVisiblesTarjetas`: **10 comprobaciones aprobadas**; cero/una/varias etiquetas, nombres largos y escapados, colores, contraste WCAG AA en ambos temas, ajuste de línea y acciones.
  - `probarPresentacionTableros`: **15 comprobaciones aprobadas**; incluye tarjetas sin etiquetas, controles y regresión de visualización.
  - `probarFase5Tableros`: **18 comprobaciones aprobadas**; incluye filtros por etiqueta y acciones/movimientos.
  - `probarColoresCSSOM`: **31 comprobaciones aprobadas**; incluye color/contraste, CSP y fallback de CSSOM.

Las pruebas browser de fase 5 provocan intencionalmente errores visibles para verificar duplicados y movimientos bloqueados por filtros; el test los espera y todas las aserciones terminaron aprobadas. El caso CSSOM también provoca un `SecurityError` sintético para comprobar el fallback.

## Errores y pendientes

Durante el ajuste de pruebas se corrigieron datos sintéticos que excedían el máximo permitido de 60 caracteres y una comparación que no normalizaba espacios; las pruebas finales pasan. No quedan errores conocidos pendientes para este cambio. Se validó en Chromium con bases sintéticas; no se modificaron funcionalidades fuera del alcance ni se realizaron commit o push.
