# AGENTS.md — Gestión de Proyectos PSA · URSA I del Este

> Instrucciones para agentes de IA (GitHub Copilot, etc.) que trabajen en este repositorio.

---

## Descripción del proyecto

Aplicación web de página única (**SPA**) para registrar, seguir y analizar proyectos de implementación de la **Policía de Seguridad Aeroportuaria (PSA)**, específicamente para la Unidad Regional de Seguridad Aeroportuaria I del Este.

Corre directamente en el navegador desde `index.html` **sin servidor back-end**. La base de datos es **SQLite3** (`vertex.db` en una carpeta seleccionable desde la app) accedida vía **File System Access API** (Chrome/Edge). `db/vertex.db` es la ubicación inicial sugerida, no una ruta obligatoria. La persistencia usa **sql.js** (WebAssembly) en memoria y confirma cada cambio solo al finalizar la escritura al archivo.

> **Requiere Chrome o Edge con selección de carpetas habilitada** en un contexto seguro (HTTPS, localhost o archivo local compatible).

---

## Stack tecnológico

| Capa | Tecnología |
|------|-----------|
| Marcado | HTML5 semántico |
| Estilos | CSS3 puro (sin frameworks) — `css/styles.css` |
| Lógica | JavaScript ES6+ (sin bundler, sin transpilador) |
| Base de datos | **SQLite 3** (`vertex.db` en carpeta autorizada) |
| Motor SQL | **sql.js 1.10.2** (WASM desde CDN en navegador; copia local en pruebas Node) |
| Acceso al archivo | **File System Access API** (Chrome/Edge ≥ 86) |
| Handles persistidos | **IndexedDB** (`psa_fs_v1/handles/vertex_db`): `{archivo, carpeta}`, compatible con handles de archivo anteriores |

---

## Estructura de archivos

```
VERTEX/
├── index.html              # Punto de entrada; solo HTML estructural
├── css/
│   └── styles.css          # Todos los estilos; variables CSS en :root
├── js/
│   ├── db.js               # SQLite + archivos autorizados; sin fallback
│   ├── migraciones.js      # DDL, esquema versionado y validación; cargar antes de db.js
│   ├── trabajo.js          # API relacional; cargar después de db.js
│   ├── proyectos.js        # CRUD y renderizado de la tabla de proyectos
│   ├── ficha-informativa.js # Posicionamiento compartido de fichas flotantes
│   ├── tableros.js         # Kanban, catálogos, búsqueda/filtros y diálogo único
│   ├── calendario.js       # Vistas mensual/semanal/agenda y fechas calendario de Buenos Aires
│   ├── actividad.js        # Consulta paginada del historial persistido
│   ├── dashboard.js        # Panel principal, métricas y accesos rápidos
│   ├── reporte-tablero.js  # Vista previa e impresión del reporte semanal por tablero
│   └── app.js              # Bootstrap, utilidades globales (PSA.*)
├── db/
│   └── vertex.db           # Base inicial; la app permite otra carpeta
├── tests/
│   ├── db.test.cjs         # Regresión SQLite, migraciones y operaciones
│   ├── tableros.browser.js # Pruebas DOM aisladas de fases 3–8
│   └── vendor/
│       └── sql.js/1.10.2/  # Artefactos locales sql.js para Node: JS, WASM y licencia
├── docs/
│   ├── arquitectura.md     # Diseño y decisiones técnicas
│   └── cambios.md          # Registro de cambios (changelog)
├── AGENTS.md               # Este archivo
└── gestion_proyectos_psa.html  # Archivo original (referencia histórica)
```

---

## Namespace global

Todo el código usa el objeto global `window.PSA` para evitar colisiones:

| Símbolo | Definido en | Descripción |
|---------|-------------|-------------|
| `PSA.DB` | `js/db.js` | API de base de datos (SQLite + FSA; configuración en IndexedDB) |
| `PSA.Esquema` | `js/migraciones.js` | Esquema 7 y migraciones versionadas 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 |
| `PSA.Trabajo` | `js/trabajo.js` | Entidades relacionales, archivo, asignaciones, orden y actividad |
| `PSA.gestionarConexionDB(elegirCarpeta)` | `js/app.js` | Selecciona carpeta o reconecta la base (requiere gesto del usuario) |
| `PSA.Proyectos` | `js/proyectos.js` | CRUD + renderizado de proyectos |
| `PSA.Tableros` | `js/tableros.js` | `render`, `abrirProyecto(id)`, `reiniciar`, `actualizarEstado`, getter `editorAbierto` |
| `PSA.Calendario` | `js/calendario.js` | Vistas mensual/semanal/agenda y clasificación compartida de vencimientos |
| `PSA.Actividad` | `js/actividad.js` | `render()`, `mostrarTarjeta(id)`, `mostrarTablero(id)`, resumen de eventos |
| `PSA.Dashboard` | `js/dashboard.js` | Panel de control e indicadores reales de proyectos, tableros y tarjetas |
| `PSA.ReporteTablero` | `js/reporte-tablero.js` | Vista previa del reporte semanal por tablero e impresión/Guardar como PDF |
| `PSA.escapeHtml(s)` | `js/app.js` | Escapa HTML (anti-XSS) |
| `PSA.formatFecha(f)` | `js/app.js` | `YYYY-MM-DD` → `DD/MM/YYYY` |
| `PSA.formatFechaHora(v)` | `js/app.js` | Presenta timestamps en `America/Argentina/Buenos_Aires`; conserva fechas puras |
| `PSA.fechaActualBuenosAires()` | `js/app.js` | Fecha actual `YYYY-MM-DD` según Buenos Aires |
| `PSA.genId()` | `js/app.js` | Genera IDs únicos |
| `PSA.toast(msg, tipo)` | `js/app.js` | Notificaciones temporales |
| `PSA.cambiarTab(viewId, btn)` | `js/app.js` | Navegación entre pestañas |
| `PSA.renderTodo()` | `js/app.js` | Actualiza proyectos, dashboard, tableros, calendario y actividad |

---

## Convenciones de código

- **Sin frameworks ni bundlers**: el código debe correr directamente desde `file://` o un servidor estático simple.
- **IIFEs** para encapsular módulos (`js/db.js`, `js/proyectos.js`, `js/dashboard.js`).
- **`app.js` sin IIFE**: es el entrypoint y expone las utilidades en `window.PSA`.
- **Sin `innerHTML` con datos del usuario sin escapar**: siempre usar `PSA.escapeHtml()`.
- **Consultas SQL parametrizadas**: usar siempre `db.run(sql, [params])` — nunca concatenación.
- **`'use strict'`** al inicio de cada módulo JS.
- **Variables CSS** en `:root` de `styles.css`; no valores de color hardcodeados en JS.
- Textos en **español (Argentina)** con acentos correctos (UTF-8).
- La CSP necesita soporte para `wasm-unsafe-eval` además de File System Access API; Chrome/Edge ≥ 86 por sí solo no garantiza compatibilidad con WebAssembly bajo esta política.
- `saveProyecto()` y `deleteProyecto()` son asíncronas: siempre esperarlas antes de limpiar formularios, renderizar o notificar éxito.
- No sustituir una base inválida por una vacía. Validar una instancia candidata antes de reemplazar la conexión.
- No inicializar archivos existentes de cero bytes. Crear solo tras confirmación de ausencia; no confiar en una marca `nueva` recordada. `conectarArchivo()` abre existentes con `showOpenFilePicker`; crear bases continúa siendo una acción explícita de carpeta.
- Antes de guardar, comprobar permiso y bytes del archivo respecto del estado confirmado. Reautorizar el handle activo no recarga SQLite ni descarta formularios: devuelve `reautorizada` y requiere reintento explícito. No confundir AbortError de Writable con cancelación de selector.
- No permitir operaciones concurrentes ni escrituras con debounce. La instancia visible solo cambia después de `write()` y `close()` exitosos.
- B1/B2: `crearBackup({enCarpeta})` exporta el estado confirmado a un destino independiente y solo confirma tras relectura, igualdad binaria y validación integral. `validarBackup(handle)` no migra ni modifica el origen. Rechazar destino activo/con contenido e identidad no verificable; no restaurar ni cambiar de conexión. B3/B4 pendientes de revisión.
- `PSA.DB.estado` y el evento `psa:db-state` centralizan conexión, ubicación, ocupación y errores. Reutilizarlos para actualizar la UI.
- No prometer acceso por una ruta escrita ni mostrar nombres de carpeta como rutas absolutas. El navegador requiere selección autorizada.
- `PSA.DB.transaccion(tx => …)` admite una función síncrona: reutilizar `tx.run/all` con parámetros y registrar eventos dentro de la misma operación. Nunca escribir entidades y actividad por separado.
- Las ediciones idempotentes de catálogos, tableros, listas, tarjetas y asignaciones no deben actualizar `updated_at`, reescribir relaciones idénticas ni registrar actividad; repetir el orden actual de listas también es no-op. Cubrirlo con pruebas sintéticas sin abrir la base habitual.
- Habilitar FK en cada instancia y después de exportar: sql.js reinicia pragmas al reabrir durante `export()`.
- No aplicar migraciones de archivos existentes sin consentimiento y respaldo exacto verificado. Rechazar versiones futuras, esquemas ajenos y cambios externos durante el proceso.
- La restauración B3 se realiza solo hacia un archivo nuevo elegido mediante carpeta; no sobrescribir el backup ni la conexión activa. Validar el destino después de write/close/relectura y conservar la conexión actual.
- El historial B4 reside en IndexedDB independiente, registra únicamente metadatos y no puede convertir un backup/restauración ya verificado en fallo. La interfaz de Administración de datos no debe usar handlers ni estilos inline.
- Reutilizar `PSA.Trabajo` en la UI, sin SQL ni persistencia alternativa en las vistas. El editor único `trabajo-dialog` sirve a tableros, listas y tarjetas; no duplicar formularios ni notificaciones.
- Mantener el detalle archivado en solo lectura y exigir contenedores activos para restaurar hijos. Diferenciar ordenar columnas (`reordenarListas`) de mover tarjetas (`moverTarjeta`/`moverTarjetas`); usar IDs explícitos y nunca alterar tareas no seleccionadas. El movimiento múltiple debe validar todo y ejecutarse en una sola transacción.
- Para DnD, usar únicamente el control `.work-drag-handle` como origen y `moverTarjeta(id, listaId, posicion)` para persistir posiciones. El arrastre es siempre individual; la selección múltiple conserva sus acciones explícitas. Mantener una alternativa por teclado y no declarar soporte táctil sin implementarlo y probarlo.
- Reiniciar la selección de tableros solo después de un cambio de base confirmado. El Esc del diálogo no debe cancelar una edición histórica de proyecto.
- El calendario agrupa eventos indexados por fecha, conserva los datos y usa roles ARIA que correspondan a la estructura real; no declarar `role="grid"` sin filas, celdas y navegación de teclado implementadas.

---

## Seguridad

- Toda salida HTML de datos del usuario pasa por `PSA.escapeHtml()` (prevención XSS).
- Las consultas SQL usan parámetros posicionales `?` (prevención de SQL injection en sql.js).
- No se envían datos a ningún servidor externo. La aplicación de navegador carga sql.js desde CDN; `tests/db.test.cjs` usa los artefactos locales incluidos y no hace solicitudes de red.
- `index.html` aplica `default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src https://cdnjs.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'`.
- `wasm-unsafe-eval` se requiere para compilar el WASM de sql.js; no habilitar `unsafe-eval` ni `unsafe-inline`. Los colores configurables se limitan a hex validado y se insertan como reglas en la hoja CSS local; los demás estilos son clases o controles nativos.
- `frame-ancestors` no es aplicable desde una meta CSP. En despliegues HTTP(S), configurarlo además como encabezado de respuesta (normalmente `frame-ancestors 'none'`). La CSP meta no sustituye encabezados del servidor.
- Los manejadores de la SPA activa se registran desde JavaScript con `addEventListener`, delegación y `data-action`; no agregar atributos `on*` ni bloques `<script>` inline. `gestion_proyectos_psa.html` es el monolito histórico independiente y no se carga desde `index.html`.

---

## Orden de carga de scripts

El orden en `index.html` es crítico:

```html
<script src="https://cdnjs.cloudflare.com/…/sql-wasm.js"></script>
<script src="js/migraciones.js"></script> <!-- define PSA.Esquema -->
<script src="js/db.js"></script>       <!-- define PSA.DB -->
<script src="js/trabajo.js"></script>  <!-- define PSA.Trabajo -->
<script src="js/proyectos.js"></script> <!-- define PSA.Proyectos -->
<script src="js/ficha-informativa.js"></script> <!-- posicionamiento compartido -->
<script src="js/tableros.js"></script> <!-- define PSA.Tableros -->
<script src="js/calendario.js"></script> <!-- define PSA.Calendario -->
<script src="js/actividad.js"></script> <!-- define PSA.Actividad -->
<script src="js/dashboard.js"></script> <!-- define PSA.Dashboard -->
<script src="js/reporte-tablero.js"></script> <!-- define PSA.ReporteTablero -->
<script src="js/app.js"></script>       <!-- inicializa todo -->
```

---

## Modelo de datos

El esquema SQLite y las migraciones se definen en `js/migraciones.js`, versión `PRAGMA user_version=7`. Ver `docs/migraciones.md` para las tablas y sus relaciones. Campos históricos de `proyectos`, que se conservan:

| Campo | Tipo | Descripción |
|-------|------|-------------|
| `id` | TEXT PK | Identificador único |
| `nombre` | TEXT | Nombre del proyecto |
| `responsable` | TEXT | Oficial/civil a cargo |
| `division` | TEXT | Área de la PSA |
| `inicio` | TEXT | Fecha inicio (ISO 8601) |
| `meta` | TEXT | Fecha objetivo |
| `fin` | TEXT | Fecha fin real |
| `estado` | TEXT | En curso / Completado / Demorado / Suspendido |
| `avance` | INTEGER | 0–100 % |
| `implementacion` | TEXT | Nivel de implementación (6 valores) |
| `cumplimiento` | TEXT | Estado de cumplimiento (5 valores) |
| `objetivo` | TEXT | Meta medible |
| `resultado` | TEXT | Resultado obtenido |
| `observaciones` | TEXT | Notas adicionales |

Campos adicionales de proyectos: `descripcion`, `tecnologias_principales`, `prioridad`, `archivado`, `responsable_id`. La ficha expone descripción y tecnologías como texto libre opcional; al guardar elimina espacios exteriores y conserva saltos internos. `saveProyecto` conserva ambos campos si se omiten en una edición. No vincular responsables por similitud de nombres ni reinterpretar avance manual como progreso calculado.

`tableros.estado_operativo` (`en_curso`, `en_pausa`, `detenido`) es informativo e independiente del archivado y las tarjetas: no bloquear operaciones por este estado. Pausa y detención exigen `motivo_estado`; reanudar lo limpia. Guardar estado y snapshots de motivos en `actividad` dentro de la misma transacción; no registrar guardados idénticos. La migración 5 → 6 inicializa En curso como valor técnico, sin evaluar la situación real.

La fase 5 administra responsables y etiquetas locales, con desactivación lógica; `tarjeta_responsables` y `tarjeta_etiquetas` conservan relaciones M:N. La migración 1 → 2 copia las asignaciones históricas de `tarjetas.responsable_id`. La UI presenta Crítica usando el valor SQLite compatible `Urgente`; no recrear ni migrar tarjetas por este alias.

La fase 6 reutiliza `tarjetas.inicio`, `tarjetas.vencimiento` y `actividad`. La migración 2 → 3 añade `actividad.tarjeta_titulo` y rellena títulos históricos; registrar un cambio de tarjeta y su evento dentro de `PSA.DB.transaccion`. Las fechas son valores locales `AAAA-MM-DD`, no instantes UTC. No se borran tarjetas físicamente: archivar conserva sus eventos y referencias válidas.

El panel fase 7 es de lectura y no modifica el esquema. Filtra entidades archivadas y contenedores inactivos; identifica completitud por `tarjetas.completada`, estados pendientes/en curso por la categoría funcional de la lista (nunca por su nombre visible), y calcula progreso como completadas / tarjetas activas por tablero. Las ventanas de fecha deben reutilizar `PSA.Calendario.seguimiento()`. Los errores de consulta se exponen, sin sustituir cifras por ceros.

---

## Tareas habituales para agentes

### Agregar un nuevo campo al formulario
1. Crear una migración secuencial en `js/migraciones.js` y actualizar la validación del esquema; no editar retroactivamente una migración aplicada.
2. Preservar el flujo de consentimiento, respaldo y activación de candidata en `js/db.js`; probar datos históricos, fallos y reapertura.
3. Agregar el campo `<label><input>` en `index.html` dentro de `<div class="grid">`.
4. Actualizar `_leerFormulario()` y `editarProyecto()` en `js/proyectos.js`.
5. Actualizar los campos de guardado de `js/db.js` y la validación del esquema, preservando los campos omitidos por las llamadas compatibles.
6. Actualizar `exportarCSV()` en `js/proyectos.js` si corresponde.
7. Evaluar la presentación en la tabla o ficha según el espacio disponible, evitando desbordamientos.

### Agregar una nueva vista/tab
1. Crear `<section id="v-nueva" class="view">` en `index.html`.
2. Agregar `<button data-view="v-nueva">` en `<nav class="tabs">`; el listener delegado de `app.js` resuelve la navegación.
3. Crear el módulo en `js/nueva-vista.js`.
4. Agregar `<script src="js/nueva-vista.js">` antes de `app.js`.
5. Llamar al render desde `PSA.renderTodo()` en `app.js`.

---

## Compatibilidad y configuración

- Las fases 2 a 8 están implementadas; Mis tareas, historial visual ampliado de proyectos y soporte táctil siguen pendientes. El panel, calendario e historial básico están disponibles en la navegación.

- No hay fallback a localStorage ni migración automática de proyectos antiguos.
- Las migraciones de esquema SQLite hasta 7 requieren consentimiento y respaldo para archivos existentes. No confundirlas con migración de formatos localStorage.
- Se restauran los handles de archivo anteriores y los nuevos registros `{archivo, carpeta}`.
- Cambiar de carpeta abre su base: no mueve ni fusiona proyectos. Crear una base vacía requiere confirmación.
- Si falla el selector, la carga o la escritura, conservar los datos confirmados y permitir reintentar. Informar errores de IndexedDB: la conexión actual puede funcionar aunque no se recuerde su ubicación.
- Uso de una sola instancia escritora por archivo; sin sincronización entre pestañas o usuarios.

## Validación

- Sin bundler ni instalación de paquetes: `node --test tests\db.test.cjs` con Node.js 22+, incluso sin conexión a Internet.
- La suite Node carga `tests/vendor/sql.js/1.10.2/sql-wasm.js` y `sql-wasm.wasm` (sql.js 1.10.2, igual a producción), ejecuta SQLite real y simula handles, permisos e IndexedDB. Todas las bases son sintéticas; no leer, abrir ni modificar `db/vertex.db` desde pruebas.
- Para verificar que la suite no depende de red: `rg -n 'cdnjs|https?://|fetch' tests/db.test.cjs`; el resultado esperado es ninguna coincidencia. Las pruebas browser aisladas conservan el modo de carga de la aplicación y pueden requerir el CDN.
- Verificar sintaxis con `node --check` y comprobar UI en Chrome/Edge para selección, permisos, reconexión y cambio de carpeta.
- `tests/tableros.browser.js` se ejecuta solo en una página aislada sin conexión real; incluye flujos de fases 3 a 7, simula archivos e IndexedDB y no se incluye en `index.html`.
- Los filtros no deben modificar relaciones, posiciones ni orden persistido. Con filtros activos, arrastre y reordenamiento en etapa deshabilitados; si una selección incluye tarjetas ocultas, pedir la confirmación explícita existente antes de mover.
- Responsables y etiquetas desactivados mantienen sus asignaciones históricas; no borrar asociaciones ni ofrecerlos para nuevas asignaciones.

---

## Notas de despliegue

- Para uso local: abrir `index.html` directamente en Chrome/Edge compatible.
- Para despliegue en servidor: servidor estático con HTTPS o localhost para habilitar acceso a archivos.
- Al abrir la app, usar **«Seleccionar carpeta»**; elegir `db/` u otra carpeta con `vertex.db`. La cabecera permite **«Cambiar carpeta de base de datos»**.
- En sesiones siguientes, la app intenta reconectarse automáticamente; si el permiso expiró aparece **«Reconectar vertex.db»**.
- Sin internet: sql.js no carga (WASM desde CDN); la app muestra error.


## Presentación de tarjetas Kanban

- Mantener visibles en cada tarjeta el título, prioridad, responsables y vencimiento.
- Fecha de inicio, etiquetas y estados secundarios van en «Más información».
- Historial, edición, orden, movimientos y archivado se agrupan en el menú contextual `details`; no volver a mostrar todos esos controles permanentemente.
- El selector de destino específico se despliega bajo demanda.
- Mantener la casilla de selección independiente y el único origen DnD `.work-drag-handle`.
- El menú contextual debe poder usarse con teclado y toque, cerrarse con Escape o clic exterior y permanecer dentro del flujo de documento para evitar recortes del contenedor Kanban.


## Tema visual

El tema claro/oscuro se administra mediante `PSA.Tema` en `js/app.js`, el atributo `data-theme` del elemento raíz y variables/overrides CSS en `css/styles.css`. La preferencia se guarda en `localStorage` (`vertex-theme`); el valor predeterminado es `light`. No usar estilos inline ni cambiar datos SQLite al alternar el tema.

El color personalizado de cada encabezado Kanban reside en `listas.color`: vacío significa predeterminado y `#RRGGBB` significa personalizado. Mantener el contraste calculado y no aplicarlo a las tarjetas.
