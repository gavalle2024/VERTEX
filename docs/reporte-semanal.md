# Reporte semanal de tablero y horario de Buenos Aires

## Alcance

Desde el detalle de un tablero, **Reporte semanal / PDF** abre un diálogo para elegir el tablero, un rango de fechas, si se deben incluir las tarjetas sin actividad registrada y si se deben incluir las actividades de tarjetas. La opción **Incluir actividades de las tarjetas** aparece seleccionada al abrir el diálogo y solo afecta la generación actual. **Semana actual** configura de lunes a domingo según `America/Argentina/Buenos_Aires`. La vista previa es opcional: **Imprimir / Guardar como PDF** genera el informe y abre directamente el diálogo nativo. La aplicación no descarga ni guarda el PDF automáticamente.

El documento incluye:

- Proyecto, tablero, período, hora de generación y zona horaria.
- **Estado operativo actual al momento de generar el reporte**, con motivo actual en pausa/detención. No representa necesariamente el estado de todo el período. Los cambios operativos del período se presentan como actividades del tablero con sus snapshots y horarios, no como cambios de tarjetas.
- Solo tarjetas activas (`tarjetas.archivada = 0`), con título, descripción, fecha de creación disponible, fechas de inicio/vencimiento, observaciones, responsables, etiquetas, prioridad, estado y etapa actual.
- Resumen de tarjetas activas y, si se incluyen actividades, eventos registrados, tarjetas creadas/modificadas, tarjetas con seguimiento y tarjetas marcadas completadas durante el período.
- Distribución actual por etapa con cantidades de tarjetas activas.
- Actividades de tarjetas activas del período, agrupadas bajo su tarjeta y etapa actual, con actor/origen y cronología. Las actividades de tarjetas archivadas no se muestran. Sin actividad se conserva la información principal de todas las tarjetas activas y se omiten las secciones de actividad.
- Actividad de tablero sin una tarjeta relacionada y, opcionalmente, las tarjetas que no tienen eventos vinculados dentro del rango.

Las cantidades de acciones se calculan a partir de eventos persistidos; no equivalen a una reconstrucción inferida del estado histórico. El detalle se agrupa usando la etapa actual de cada tarjeta. El historial existente solo contiene las operaciones que VERTEX registró; la ausencia de eventos no demuestra que una tarjeta no haya tenido actividad antes de que existiera el registro.

## Datos y consulta

La vista utiliza `PSA.Trabajo.getTableros()`, `getListas()`, `getTarjetas()`, `getActividad()` y `PSA.DB.getProyectos()`. No ejecuta SQL desde la UI, no hace consultas de actividad por cada tarjeta y no modifica las entidades. La lista se filtra por el indicador real `tarjetas.archivada`, nunca por el nombre ni la categoría de una lista; también se filtran las actividades para que solo los IDs de tarjetas activas puedan asociarse a una tarjeta del reporte. `getActividad()` se consume en todas sus páginas de hasta 200 filas, limitado al tablero elegido; luego los eventos se filtran por el día calendario de Buenos Aires y se ordenan cronológicamente. Si se desactivan las actividades y también las tarjetas sin actividad, no se consulta `getActividad()`.

No existe actualmente un campo ni una tabla de criterios asociados a tarjetas en el esquema SQLite, por lo que el reporte no inventa ni deriva criterios. Se conservan los campos principales disponibles en el modelo.

Los eventos de seguimiento presentan el snapshot disponible en el evento: tipo, fecha, estado, vencimiento y descripción cuando existen. La atribución reproduce el campo `actor` de SQLite; la aplicación no autentica usuarios ni inventa nombres. Las descripciones y demás datos dinámicos se escapan antes de formar el documento.

La distribución corresponde al estado actual, no a una instantánea histórica del fin de semana. Las tarjetas sin actividad se definen como tarjetas actuales que no tienen un evento asociado en el rango elegido; los eventos generales del tablero no las excluyen de esa lista.

## Fechas y zona horaria

`PSA.formatFechaHora()` convierte los timestamps con `Z` o desplazamiento explícito a `America/Argentina/Buenos_Aires`. Las cadenas históricas sin zona, por ejemplo `YYYY-MM-DD HH:mm:ss`, se interpretan como hora civil de Buenos Aires, no como UTC. SQLite no conservó la zona del dispositivo de origen en esos valores, por lo que su huso original no se puede recuperar de manera concluyente.

Las fechas puras `YYYY-MM-DD` de inicio, vencimiento y seguimiento se conservan como días calendario, sin aplicar desplazamientos UTC. El calendario, filtros de vencimiento, fecha de hoy y semana actual toman el día de Buenos Aires. Ninguna de estas operaciones modifica los valores guardados en SQLite.

## Impresión y limitaciones

La salida se realiza con `window.print()` y el diálogo nativo del navegador; el usuario puede seleccionar «Guardar como PDF». El documento usa una página A4 vertical, reglas de paginación y numeración mediante CSS de impresión. La compatibilidad visual y los encabezados/pies de página pueden variar entre versiones de Chromium y otros navegadores. No se agregó una biblioteca PDF y no hay descarga automática.

El encabezado de impresión muestra el nombre del tablero y el rango mediante el título del documento, que algunos navegadores toman como nombre sugerido del archivo. Es necesario comprobar el diálogo real de impresión y la salida final en Chrome/Edge del entorno de destino.

## Cambios realizados

- `index.html`: acción en el detalle del tablero y diálogo de configuración/vista previa; se carga el nuevo módulo antes de `app.js`.
- `js/reporte-tablero.js`: selección, validación de rango, lectura paginada, composición escapada del reporte y llamada al diálogo de impresión.
- `js/app.js`: formato compartido en Buenos Aires, conversión de fecha de eventos y fecha actual de Buenos Aires.
- `js/calendario.js`, `js/tableros.js`, `js/actividad.js`, `js/seguimiento.js` y `js/dashboard.js`: fechas actuales o timestamps visibles migrados a los helpers compartidos; las fechas puras no se convierten.
- `css/styles.css`: diálogo, vista previa, impresión A4, paginación y numeración.
- `tests/tableros.browser.js`: regresión con base sintética para límites de medianoche en BA, paginación mayor a 200 eventos, aislamiento por tablero, escape HTML, sección opcional y llamada a imprimir.
- `AGENTS.md`, `docs/arquitectura.md` y `docs/cambios.md`: estructura del módulo y decisiones documentadas.

### Exclusión de tarjetas archivadas y selección de actividades (2026-12-23)

- Causa: el reporte incluía todas las tarjetas del tablero y solo separaba archivadas para un conteo; las archivadas podían reaparecer en el detalle o en «Otras actividades». Además, siempre consultaba la actividad y el formulario solo permitía incluir/excluir tarjetas sin actividad.
- Ahora se filtran las tarjetas archivadas desde la colección de datos; todas las secciones y cantidades de tarjetas usan solo activas. Sus IDs no se admiten al agrupar actividades. Una tarjeta activa en una lista llamada «Archivadas» se conserva.
- El checkbox **Incluir actividades de las tarjetas** está activado por defecto. Desactivado, omite historiales, actividades generales del tablero, métricas dependientes de eventos y el aviso de historial. Si también está desactivada la lista opcional de tarjetas sin actividad, no se consulta el historial.
- Todas las tarjetas activas se presentan aunque no tengan eventos, con sus datos principales. No se crean encabezados de actividad por tarjeta cuando no hay eventos. Se conserva el selector preexistente de tarjetas sin actividad.
- La fecha de creación (`created_at`) se presenta cuando está disponible. No se agregó «criterios»: el esquema actual no modela ese dato.
- **Archivos modificados:** `index.html`, `js/reporte-tablero.js`, `tests/tableros.browser.js`, `docs/reporte-semanal.md` y `docs/cambios.md`.
- **Pruebas específicas:** se amplió `probarReporteSemanalYZonaHoraria()` con datos SQLite sintéticos para tarjetas activas/archivadas, actividad dentro del período, actividad archivada, lista llamada «Archivadas», estado predeterminado del checkbox, orden cronológico, fechas visibles, no consulta al desactivar ambas opciones y comparación de registros antes/después.
- **Resultados:** `probarReporteSemanalYZonaHoraria()` aprobó **29/29** comprobaciones en Edge. Se generaron PDFs sintéticos reales con Edge headless mediante Playwright: con actividades, **13 páginas / 72.219 bytes**; sin actividades, **2 páginas / 45.408 bytes**. `pypdf` confirmó que todas las páginas contienen texto, que ambos documentos conservan tarjetas activas y que ninguno contiene tarjetas archivadas; el PDF sin actividades tampoco contiene eventos ni encabezados de actividad. Se comprobó teclado con Espacio, formulario de una columna a 390 px y colores distintos en temas claro/oscuro.
- `node --check js/reporte-tablero.js`, `node --check tests/tableros.browser.js`, `node --test tests/db.test.cjs` (**115/115**) y `git diff --check`: aprobados. Se compararon tarjetas y actividad SQLite sintéticas antes/después de generar ambos modos; no hubo modificaciones.
- **Pendiente:** revisar manualmente el diálogo nativo visible de «Guardar como PDF» en Chrome/Edge. Los PDFs se generaron directamente desde Chromium headless; no se automatizó ese diálogo. No se accedió ni modificó `db/vertex.db`.

**Implementación original del reporte:** no alteró tablas, columnas, restricciones, claves, índices, datos ni versión de esquema. La incorporación posterior del estado operativo utiliza las columnas del esquema 6, documentadas en [migraciones.md](migraciones.md); no las modifica al generar el informe. No se abrió ni utilizó `db/vertex.db`; las pruebas del navegador usaron una base SQLite sintética en memoria y handles simulados.

### Estado operativo (2026-12-04)

El encabezado agrega estado y motivo vigentes, escapados, con saltos de línea y ajuste de palabras largas. Vista previa e impresión directa reutilizan el mismo documento. Los eventos operativos se resumen mediante `PSA.Actividad.resumir()`, conservando motivos anteriores; no se infieren estados históricos a partir del valor actual.

Validación: `probarEstadoOperativoTableros()` comprueba el contenido de vista previa y del documento enviado a `window.print()` (interceptado), en escritorio y a 390 px. La regresión completa `probarReporteSemanalYZonaHoraria()` conserva sus 22 comprobaciones, incluida impresión directa y límites de Buenos Aires. No se volvió a validar en esta tarea el diálogo nativo «Guardar como PDF» ni una salida binaria nueva en Chrome/Edge.

## Validación

- `node --check` de los módulos JavaScript modificados y `tests/tableros.browser.js`: aprobado.
- `node --test tests/db.test.cjs`: 110 pruebas aprobadas, 0 fallidas.
- `probarReporteSemanalYZonaHoraria()` en Chromium aislado: 11 comprobaciones aprobadas antes de incorporar la comprobación adicional UTC; incluida la lectura de más de una página, el límite de medianoche, el aislamiento de eventos por tablero, el escape del contenido y la llamada a `window.print()`.
- Se incorporó una comprobación adicional y explícita para UTC 12:00 → 09:00, UTC 15:00 → 12:00 y UTC 00:00 → 21:00 del día anterior.
- CSS de impresión emulado en Chromium: el documento impreso aparece, el resto de la SPA y el diálogo quedan ocultos y se aplica la página nombrada `report` con tamaño A4.
- `git diff --check`: aprobado.

### Validación PDF real

Se generaron archivos PDF binarios reales con `Page.printToPDF` desde datos sintéticos y el CSS A4 equivalente al reporte:

| Navegador | Versión | Archivo | Tamaño | Páginas |
|---|---|---|---:|---:|
| Chrome | 158.0.8127.88 | `reporte-semanal-chrome.pdf` | 86.274 bytes | 3 |
| Edge | 158.0.4370.61 | `reporte-semanal-edge.pdf` | 86.288 bytes | 3 |

Los PDFs temporales se conservaron fuera del repositorio, en la carpeta de estado de sesión de Copilot. Ambos se abrieron y procesaron correctamente con `pypdf`; las tres páginas contienen texto y ninguna página está vacía. La extracción confirmó:

- Tablero sintético seleccionado y período visible.
- Resumen ejecutivo y distribución por etapa.
- Tarjetas activas, responsables, etiquetas, prioridad y fechas.
- Descripciones y actividades dentro del contenido.
- Horarios sintéticos de Buenos Aires representados a 09:00, 12:00 y 21:00.
- Sección de tarjetas sin actividad.
- Numeración automática en el pie generado por el motor de impresión.

La extracción de texto representa los acentos con una codificación distinta en el lector de PDF, pero el contenido fue generado con UTF-8 y debe verificarse visualmente en los visores PDF de destino.

### Pendientes y limitaciones

- La vista previa visual y los saltos de página deben revisarse manualmente en una ventana visible de Chrome/Edge. Las comprobaciones automatizadas verifican estructura, extracción de contenido y páginas no vacías.
- La automatización invocó `Page.printToPDF`; no interactuó con el diálogo nativo visible ni seleccionó manualmente «Guardar como PDF».

## Corrección de habilitación de impresión directa

### Causa

El botón se habilitaba únicamente al completar `generarVistaPrevia()`. Además, el listener `input` deshabilitaba el botón cada vez que cambiaba el formulario. La función `imprimir()` dependía de que el artículo de vista previa ya estuviera generado, por lo que obligaba a abrirla antes de imprimir.

### Cambios

- `js/reporte-tablero.js`: se agregó validación inmediata del tablero y del período (`desde`/`hasta`) y el botón se habilita cuando esos datos son válidos. Cambiar o vaciar una fecha, invertir el rango o quitar la selección vuelve a deshabilitarlo. La generación del documento se comparte entre la vista previa y la impresión directa; esta última prepara el artículo de impresión sin mostrar la vista previa. Se conserva la limpieza del artículo después de imprimir.
- `tests/tableros.browser.js`: se añadieron pruebas de tablero ausente, fechas faltantes, período invertido, rehabilitación del período corregido, impresión directa sin vista previa e igualdad de información con la vista previa.
- No fue necesario cambiar el HTML ni los estilos.

### Validación de la corrección

- `probarReporteSemanalYZonaHoraria()` ejecutada en Chrome 158.0.8127.88: 21 comprobaciones aprobadas.
- La misma prueba ejecutada en Microsoft Edge 158.0.4370.61: 21 comprobaciones aprobadas.
- En ambos navegadores se comprobó que la impresión se puede iniciar sin mostrar la vista previa, que las fechas inválidas deshabilitan el botón y que la salida contiene la misma información que la vista previa.
- Las comprobaciones UTC-3 existentes aprobaron en ambos navegadores; no se modificaron las conversiones de `America/Argentina/Buenos_Aires`.
- `node --check js/reporte-tablero.js` y `node --check tests/tableros.browser.js`: aprobados.
- `node --test tests/db.test.cjs`: 110 pruebas aprobadas, 0 fallidas.
- No se modificó el esquema ni los datos SQLite y no se usó la base productiva.

Luego se agregaron eventos sintéticos con marcas UTC 12:00, 15:00 y 00:00 al reporte y una comprobación de su representación local. La prueba completa se repitió:

- Chrome 158.0.8127.88: 22 comprobaciones aprobadas.
- Microsoft Edge 158.0.4370.61: 22 comprobaciones aprobadas.
- Se generó un PDF desde el artículo de impresión de la aplicación mediante `Page.printToPDF` en cada navegador: `reporte-directo-chrome-final.pdf` (83.489 bytes) y `reporte-directo-edge-final.pdf` (83.503 bytes). Ambos tienen 13 páginas, sin páginas vacías; la extracción confirmó el título, tablero, extremos de la paginación del historial, responsable y horarios locales 09:00, 12:00 y 21:00.
- Estos PDF y los datos de prueba están fuera del repositorio y no se crearon con la base productiva.
