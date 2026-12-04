# Reporte semanal de tablero y horario de Buenos Aires

## Alcance

Desde el detalle de un tablero, **Reporte semanal / PDF** abre un diálogo para elegir el tablero, un rango de fechas y si se deben incluir las tarjetas sin actividad registrada. **Semana actual** configura de lunes a domingo según `America/Argentina/Buenos_Aires`. La vista previa se presenta antes de usar **Imprimir / Guardar como PDF**; la aplicación no descarga ni guarda el PDF automáticamente.

El documento incluye:

- Proyecto, tablero, período, hora de generación y zona horaria.
- Resumen de tarjetas actuales, eventos registrados, tarjetas creadas/modificadas, tarjetas con seguimiento y tarjetas marcadas completadas durante el período.
- Distribución actual por etapa, con cantidades activas y archivadas.
- Tarjetas vinculadas a eventos del período, agrupadas por su etapa actual, con descripción, fechas, responsables, etiquetas, prioridad, estado, actor/origen registrado y cronología.
- Actividad de tablero sin una tarjeta relacionada y, opcionalmente, las tarjetas que no tienen eventos vinculados dentro del rango.

Las cantidades de acciones se calculan a partir de eventos persistidos; no equivalen a una reconstrucción inferida del estado histórico. El detalle se agrupa usando la etapa actual de cada tarjeta. El historial existente solo contiene las operaciones que VERTEX registró; la ausencia de eventos no demuestra que una tarjeta no haya tenido actividad antes de que existiera el registro.

## Datos y consulta

La vista utiliza `PSA.Trabajo.getTableros()`, `getListas()`, `getTarjetas()`, `getActividad()` y `PSA.DB.getProyectos()`. No ejecuta SQL desde la UI, no hace consultas de actividad por cada tarjeta y no modifica las entidades. `getActividad()` se consume en todas sus páginas de hasta 200 filas, limitado al tablero elegido; luego los eventos se filtran por el día calendario de Buenos Aires y se ordenan cronológicamente.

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

**SQLite no fue modificado:** no se alteraron tablas, columnas, restricciones, claves, índices, datos ni versión de esquema. No se abrió ni utilizó `db/vertex.db`; las pruebas del navegador usaron una base SQLite sintética en memoria y handles simulados.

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

- La ejecución automática no pudo cargar la aplicación mediante el servidor HTTP dentro del proceso Chromium controlado por Selenium en este entorno; por ello, el PDF final se generó desde un documento temporal aislado que reutiliza el CSS A4 del informe y datos sintéticos. No se utilizaron `db/vertex.db` ni datos productivos.
- Falta completar visualmente en Chrome/Edge la vista previa de la aplicación real, los saltos de página, los encabezados/pies y «Guardar como PDF» desde el diálogo nativo. Tampoco se confirmó una descarga real mediante el botón del diálogo dentro de la SPA.
- Debe repetirse `probarReporteSemanalYZonaHoraria()` después de incorporar el caso UTC adicional para actualizar el conteo final de comprobaciones aprobadas.
