# Presentación y personalización de tableros

## Interfaz

En Tableros, cada vista previa conserva el nombre y las acciones originales Abrir, Editar y Archivar en una fila. Los nombres extensos se recortan visualmente; el dato completo no cambia. El icono informativo muestra la descripción del **tablero** asociado al proyecto; no modifica la tabla histórica de proyectos. La descripción deja de aparecer en el catálogo y el detalle abierto, pero permanece en el editor.

La ficha es una región de solo lectura con descripción completa y scroll interno. Comparte las clases visuales del Calendario y `PSA.FichaInformativa.posicionar`: CSSOM posiciona junto al origen y limita la ficha al viewport. Se actualiza al seleccionar otro tablero, conserva la selección al renderizar cuando sigue visible, y cierra con Escape, botón de cierre, clic exterior, cambio de vista o conexión. Escape devuelve el foco. No abre un formulario ni ejecuta operaciones de escritura.

Las tarjetas Kanban ya no mostraban descripción en su resumen: se conserva esa presentación, incluidos prioridad, responsables, vencimiento y el resto de datos secundarios. La descripción sigue en el editor y en la búsqueda; no se alteraron seguimiento, historial, movimiento o acordeón.

## Colores

El menú de cada etapa tiene **Cambiar color**, que abre el editor existente con selector nativo. Elegir un color desmarca «Usar color predeterminado»; marcar esa opción y guardar restablece el estilo anterior. Solo el encabezado recibe el fondo personalizado, no la columna ni las tarjetas. El color se conserva independientemente del tema y de los demás encabezados.

La API acepta vacío o hexadecimal de seis dígitos, normaliza a minúsculas y mantiene categoría, posición y demás datos. La escritura y el evento de modificación comparten transacción; repetir el mismo color no modifica `updated_at` ni genera actividad. CSSOM inserta únicamente colores hexadecimales validados, sin estilos inline. Para el texto, contador e icono se elige negro o blanco según luminancia relativa sRGB, garantizando un contraste mínimo teórico de 4,58:1 para un fondo sólido; los controles del menú conservan su propio estilo.

## SQLite: esquema 5

La migración `4 → 5` ejecuta `ALTER TABLE listas ADD COLUMN color TEXT NOT NULL DEFAULT '' CHECK(color = '' OR (length(color) = 7 AND color GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'))`. El vacío representa el color predeterminado. No reconstruye tablas, índices ni relaciones. Las listas existentes reciben vacío; las iniciales y nuevas también. Versiones anteriores migran secuencialmente. El proceso previo exige consentimiento, respaldo exacto verificado, control de cambios externos y escritura confirmada; un error revierte la candidata. No se migraron datos productivos.

### Tablas y relaciones vigentes

Los timestamps nuevos son `TEXT NOT NULL` con valor UTC por defecto, salvo los timestamps históricos de proyectos, que admiten `NULL` y tienen valor local por defecto. Los identificadores y referencias son `TEXT`; los indicadores y posiciones son `INTEGER`.

| Tabla | Campos, claves y restricciones principales |
|---|---|
| `proyectos` | `id TEXT PRIMARY KEY`, `nombre` y `responsable TEXT NOT NULL`; `division`, `inicio`, `meta`, `fin`, `estado`, `implementacion`, `cumplimiento`, `objetivo`, `resultado`, `observaciones`, `created_at`, `updated_at` son `TEXT` con valores predeterminados; `avance INTEGER DEFAULT 0`; `descripcion TEXT NOT NULL DEFAULT ''`, `prioridad TEXT NOT NULL DEFAULT 'Media'` con CHECK Baja/Media/Alta/Urgente, `archivado INTEGER NOT NULL DEFAULT 0` con CHECK 0/1 y `responsable_id TEXT` FK a responsables. |
| `responsables` | `id TEXT PRIMARY KEY NOT NULL`, `nombre TEXT NOT NULL` no vacío, `archivado INTEGER NOT NULL DEFAULT 0` CHECK 0/1, `created_at`, `updated_at`. |
| `tableros` | `id TEXT PRIMARY KEY NOT NULL`, `proyecto_id TEXT NOT NULL` FK a proyectos, `nombre TEXT NOT NULL` no vacío, `descripcion TEXT NOT NULL DEFAULT ''`, `archivado INTEGER NOT NULL DEFAULT 0` CHECK 0/1, timestamps. |
| `listas` | `id TEXT PRIMARY KEY NOT NULL`, `tablero_id TEXT NOT NULL` FK a tableros, `nombre TEXT NOT NULL` no vacío, `categoria TEXT NOT NULL DEFAULT 'pendiente'` con CHECK de cinco categorías, `posicion INTEGER NOT NULL` entera no negativa, `archivado INTEGER NOT NULL DEFAULT 0` CHECK 0/1, timestamps y `color TEXT NOT NULL DEFAULT ''` con CHECK descrito arriba. |
| `tarjetas` | `id TEXT PRIMARY KEY NOT NULL`, `lista_id TEXT NOT NULL` FK a listas, `titulo TEXT NOT NULL` no vacío, `descripcion`, `inicio`, `vencimiento`, `observaciones TEXT NOT NULL DEFAULT ''`, `responsable_id TEXT` FK a responsables, `prioridad TEXT NOT NULL DEFAULT 'Media'` con CHECK, `completada`, `archivada INTEGER NOT NULL DEFAULT 0` CHECK 0/1, `posicion INTEGER NOT NULL` entera no negativa, timestamps; CHECK de orden inicio/vencimiento. |
| `etiquetas` | `id TEXT PRIMARY KEY NOT NULL`, `nombre TEXT NOT NULL` no vacío, `color TEXT NOT NULL`, timestamps, `archivado INTEGER NOT NULL DEFAULT 0` CHECK 0/1. La API valida el hexadecimal. |
| `tarjeta_etiquetas` | `tarjeta_id`, `etiqueta_id TEXT NOT NULL`, PK compuesta y FK a tarjetas y etiquetas. |
| `tarjeta_responsables` | `tarjeta_id`, `responsable_id TEXT NOT NULL`, PK compuesta y FK a tarjetas y responsables; `created_at`. |
| `actividad` | `id INTEGER PRIMARY KEY AUTOINCREMENT`, `proyecto_id`, `tablero_id`, `tarjeta_id TEXT` FK opcionales, `tipo`, `detalle TEXT NOT NULL`, `actor TEXT NOT NULL DEFAULT 'Instalación local'`, `created_at`, `tarjeta_titulo TEXT NOT NULL DEFAULT ''`. |
| `seguimiento_tarjeta` | `id TEXT PRIMARY KEY NOT NULL`, `tarjeta_id TEXT NOT NULL` FK a tarjetas, `clave_creacion TEXT NOT NULL UNIQUE`, `fecha TEXT NOT NULL` CHECK de formato, `tipo TEXT NOT NULL` CHECK de cuatro opciones, `descripcion TEXT NOT NULL` no vacía, `estado TEXT NOT NULL` CHECK de cuatro opciones, `vencimiento TEXT NOT NULL DEFAULT ''` CHECK de formato, timestamps. |

Todas las FK declaradas usan `ON DELETE RESTRICT`. La migración de color no cambia índices: `idx_proyectos_responsable`, `idx_tableros_proyecto`, `idx_listas_tablero`, `idx_tarjetas_lista`, `idx_tarjetas_responsable`, `idx_tarjetas_vencimiento`, `idx_etiquetas_tarjeta`, `idx_actividad_proyecto`, `idx_actividad_tablero`, `idx_actividad_tarjeta`, `idx_tarjeta_responsables_responsable`, `idx_seguimiento_tarjeta_fecha` e `idx_seguimiento_tarjeta_estado`. SQLite crea además índices automáticos para claves primarias y únicas según corresponda. Para el DDL y la evolución histórica completos, ver [migraciones](migraciones.md).

## Archivos modificados

- [index.html](../index.html), [styles.css](../css/styles.css): ficha, fila de acciones y estilos.
- [ficha-informativa.js](../js/ficha-informativa.js), [calendario.js](../js/calendario.js), [tableros.js](../js/tableros.js): posicionamiento compartido e interfaz.
- [migraciones.js](../js/migraciones.js), [trabajo.js](../js/trabajo.js): migración y persistencia.
- [db.test.cjs](../tests/db.test.cjs), [tableros.browser.js](../tests/tableros.browser.js): regresiones sintéticas.
- [README.md](../README.md), [AGENTS.md](../AGENTS.md), [migraciones.md](migraciones.md), [cambios.md](cambios.md) y este documento.

## Pruebas realizadas

- `node --test tests\db.test.cjs`: 110 aprobadas; incluye migración v4, rollback, respaldo exacto, restricciones, no-op y reapertura de colores.
- Chromium aislado con archivos/IndexedDB simulados: presentación 15 comprobaciones en cada ancho 390, 768 y 1280 px; ficha dentro del viewport y sin desborde de documento. Reapertura del archivo sintético confirmó color.
- Regresiones browser: interfaz 81, ficha Calendario 17, movimiento 18, filtros/fase 5 18, arrastre 22, fase 6 25, CSSOM 31, seguimiento 31, dashboard 28, persistencia A3 27, backups B1/B2 14, B3/B4 8, objetivos 31 y tema 6. El acordeón está incluido en interfaz.
- Auto-scroll: 218 comprobaciones aprobadas simulando `document.hidden=false`; la primera ejecución sin simulación falló porque el navegador automatizado informa la página como oculta y el código detiene el ciclo. No equivale a validar una ventana física en primer plano.
- `node --check` sobre los JS modificados y la prueba browser; `git diff --check`.

## Pendientes

Revisión local y validación manual en Chrome/Edge con selectores y permisos reales, teclado, lector de pantalla y apariencia en los equipos de destino. La migración productiva requiere autorización explícita y respaldo; no se abrió ni modificó la base productiva durante estas pruebas. Sin commit ni push.
