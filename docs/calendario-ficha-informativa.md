# Calendario: tarjetas compactas y ficha informativa

**Fecha:** 2026-11-13. Implementación local; sin cambios de esquema o persistencia.

## Objetivo

Cada evento del Calendario muestra exclusivamente el título de tarjeta y un icono de historial. El título se recorta visualmente con puntos suspensivos, sin modificar el dato. El icono tiene tooltip nativo `Ver historial`, etiqueta accesible específica de la tarjeta y foco visible.

El título abre una ficha nueva y exclusivamente informativa. No invoca `PSA.Tableros.abrirTarjeta()`, no abre los formularios de alta/edición y no crea una segunda ficha por cada evento.

## Datos y componentes reutilizados

`PSA.Trabajo.getTarjetas()` devuelve las tarjetas confirmadas con sus relaciones. El módulo conserva su filtro de tarjetas/contendedores activos y busca la tarjeta por `data-card-id`. La ficha usa:

- Título completo y descripción.
- Nombre del tablero y etapa/lista.
- Responsables asignados; se admite el nombre individual compatible cuando esté disponible.
- Inicio y vencimiento, formateados con `PSA.formatFecha()`.
- Completitud real: Completada o No completada, solo si el modelo contiene 1 o 0.

Se omiten valores vacíos. No se inventan responsables, descripciones, fechas ni identidades. Se usa `PSA.escapeHtml()` para título y datos multilínea. La descripción extensa queda después de los datos breves y se consulta mediante scroll interno.

El icono continúa llamando a **`PSA.Actividad.mostrarTarjeta(id)`**, sin cambiar esa función ni duplicar historial. En esta versión esa API abre la vista Actividad filtrada por tarjeta. El modal Seguimiento de tarjeta existente sigue disponible desde Kanban; no se altera su API ni su comportamiento.

## Ficha flotante

Un único `aside#calendario-ficha` fuera del contenedor de las celdas evita el recorte causado por overflow. Es una región accesible, no un modal: no bloquea el Calendario y no contiene campos editables. Máximo 360 px de ancho, borde de 8 px, altura limitada al espacio disponible y scroll interno; variables del tema claro/oscuro.

Se coloca junto al título, arriba o abajo según el espacio y dentro del viewport. Las coordenadas se insertan como valores numéricos en una `CSSStyleSheet` construida/adoptada, sin estilos inline ni cambios a CSP. Si CSSOM no está disponible, se conserva la posición predeterminada dentro de la pantalla y se emite un aviso; no se bloquea la consulta.

En pantallas pequeñas las vistas mensual/semanal mantienen siete columnas y usan scroll horizontal interno con ancho mínimo de grilla de 700 px. No se reorganizan días ni tarjetas; esto deja espacio para un título legible junto al icono. Agenda conserva su organización.

## Apertura, cierre y eventos

- Clic en un título abre la ficha y actualiza `aria-expanded`/`aria-controls`.
- Clic en otro título reemplaza el contenido y desactiva el título anterior.
- Clic interno no cierra. El clic de apertura no se interpreta como clic externo.
- Clic externo o botón Cerrar cierran; Escape cierra y devuelve foco al título, sin desplazar la página.
- Escape respeta diálogos abiertos y eventos ya gestionados por otros componentes. El cierre propio consume el evento para no cancelar accidentalmente otra edición.
- El icono de historial cierra la ficha y ejecuta únicamente la acción de historial correspondiente.
- No hay timers ni cierre automático. Scroll/resize recolocan la ficha sin cerrarla por salir el título del viewport.
- Un rerender conserva la selección si la tarjeta sigue apareciendo. Si deja de estar disponible, se limpia la ficha.
- Al abandonar Calendario, un observador del atributo `class` de la vista limpia la selección. `reiniciar()` también la cierra.

Listeners delegados registrados una sola vez durante `DOMContentLoaded`; no se agregan listeners en cada apertura o render. Los listeners estables de documento/resize no hacen trabajo de ficha cuando está cerrada. Se observa solo la clase de la vista, sin modificar navegación global.

## Fechas y persistencia

Se conservaron `_crearEventosPorFecha()`, `_celda()`, los filtros de tarjetas activas, la navegación de períodos y los algoritmos de mes/semana/agenda. Siguen mostrándose tres eventos por día y los restantes bajo el grupo existente. Inicio y vencimiento coincidentes siguen produciendo una sola aparición.

La ficha solo lee datos confirmados. No ejecuta transacciones, crea registros, registra actividad ni modifica SQLite. No se abrió ni manipuló la base habitual o sus auxiliares.

## Archivos modificados

- `js/calendario.js`: render compacto y ciclo de vida de ficha.
- `index.html`: una única ficha informativa y botón de cierre.
- `css/styles.css`: icono/título, elipsis, ficha y adaptación móvil.
- `tests/tableros.browser.js`: nueva prueba y actualización de expectativas de la fase 6, que antes abría el editor.
- `docs/calendario-ficha-informativa.md`: este documento.

## Validaciones ejecutadas

- `probarFichaCalendario()`: **17 comprobaciones aprobadas**. Solo título/icono, fechas/grupo conservados, contenido escapado y por tarjeta, sin editor, foco/ARIA, clic interno/externo, Escape, convivencia con otro diálogo, historial independiente, ningún timer y ninguna acumulación de listeners, rerender y salida de la vista.
- Chromium real: clic del título, clic dentro de ficha y Escape; editor cerrado. Capturas y medidas a 1280 y 390 px, ambos temas, ficha dentro del viewport, título truncado y scroll interno.
- Las **15 suites browser previas** pasaron: seguimiento 31, acordeón 17, interfaz 79, movimientos 18, fase 5 18, DnD 22, auto-scroll 218 (incluye comprobaciones por cuadro), fase 6 25, CSSOM 31, dashboard 28, A3 27, B1/B2 14, B3/B4 8, tema 6 y Objetivo 31.
- `node --check js/calendario.js` y `node --check tests/tableros.browser.js`: correctos.
- `node --test tests/db.test.cjs`: **109 aprobadas, 0 fallidas**.
- `git diff --check`: correcto.

Todos los datos son sintéticos. El reporte de navegador mostró el 404 previo de `favicon.ico`; en el último recorrido hubo además un aviso de Chromium sobre beforeunload durante navegación sintética sin gesto de usuario. No se modificó esa protección y ninguna aserción falló por ella.

## Límites

No hay nuevas dependencias ni cambios a Kanban, seguimiento, historial, filtros, esquema o permisos. El tooltip del icono usa el mecanismo nativo del navegador. Lectores de pantalla físicos y File System Access real no fueron certificados por estas pruebas. Sin commit, push ni cambios remotos; pendiente de revisión local.