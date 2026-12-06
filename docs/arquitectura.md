# Arquitectura — Gestión de Proyectos PSA

**Versión de esquema:** 7 (datos adicionales de proyectos)

El seguimiento se implementa en `js/seguimiento.js`, sobre `PSA.Trabajo` y la tabla nueva `seguimiento_tarjeta`. La auditoría permanece en `actividad` y se escribe en la misma transacción; no se duplican eventos. El detalle de diseño, migración 3 → 4, campos, índices, pruebas y límites está en [seguimiento-tarjetas.md](seguimiento-tarjetas.md). La base productiva no se migró durante el desarrollo.

**Fecha:** 2026-10-25

## Visión general

SPA estática en HTML, CSS y JavaScript sin frameworks, bundler ni backend. Se abre desde un archivo local compatible o un servidor estático en contexto seguro.

Los proyectos se almacenan exclusivamente en **SQLite3**, en el archivo `vertex.db` de una carpeta autorizada por el usuario. El archivo [../db/vertex.db](../db/vertex.db) es una ubicación inicial, no una ruta fija.

```text
index.html + css/styles.css
          |
       js/app.js (bootstrap, conexión, notificaciones)
          |
   +------+-----------+------------+------------------+
   |                       |                |
js/proyectos.js       js/dashboard.js   js/tableros.js
   |                       |                |
   |                 js/calendario.js  js/actividad.js
   |                       |                |
   +-----------------------+-----------js/trabajo.js
   +-------- js/db.js -----+----------------+
                 |
            sql.js / WASM
                   |
      File System Access API -> carpeta elegida / vertex.db
                 |
      IndexedDB -> handles autorizados, no proyectos

Node tests -> tests/vendor/sql.js/1.10.2 (JS + WASM local; sin CDN)
```

## Módulos y responsabilidades

### Presentación

[index.html](../index.html) contiene cabecera, conexión, overlays, formulario/listado de proyectos, panel de control, tableros, calendario e historial, además de un único diálogo reutilizable para editar tarjetas. [styles.css](../css/styles.css) concentra estilos, variables, estados, columnas con desplazamiento horizontal, vistas temporales, panel adaptable e impresión.

La cabecera mantiene visible la opción de cambiar de carpeta. Se muestran el nombre de la carpeta, el archivo y el estado de operación o error. No se presenta ese nombre como una ruta absoluta.

### Persistencia: [db.js](../js/db.js)

Encapsulado en una IIFE bajo `PSA.DB`. La aplicación de navegador utiliza sql.js 1.10.2 desde cdnjs; ese mecanismo no se modifica para habilitar las pruebas locales.

Se carga primero [migraciones.js](../js/migraciones.js) (`PSA.Esquema`) y después de DB se carga [trabajo.js](../js/trabajo.js) (`PSA.Trabajo`). El detalle de esquema, APIs y recuperación está en [migraciones.md](migraciones.md). La fase 3 agrega presentación sobre estas APIs sin cambiar la persistencia.

| API | Resultado |
|---|---|
| `init()` | Promise con el estado inicial y restauración de acceso si es posible |
| `configurarCarpeta()` | Promise con `{ok, nombre}` o `{ok: false, cancelado: true}` |
| `solicitarPermiso()` | Promise con el mismo resultado; conserva la conexión pendiente si se deniega |
| `conectarArchivo()` | Selector de archivo conservado para consumidores anteriores; resultado asíncrono uniforme |
| `getProyectos()` | Proyectos ordenados por inicio y creación descendentes |
| `saveProyecto(p, esNuevo)` | Promise que se resuelve tras persistir al archivo |
| `deleteProyecto(id)` | Promise que se resuelve tras persistir al archivo |
| `exportarDB()` | Binario SQLite completo del estado confirmado o `null` |
| `crearBackup({enCarpeta})` | Selección y escritura de copia independiente, relectura e integridad verificadas; no modifica la conexión |
| `validarBackup(handle)` | Diagnóstico de una copia en una instancia independiente; sin escritura ni migración |
| `estado` | `{useSQLite, tieneArchivo, esperaPermiso, ocupado, ubicacion, error}` |
| `migrarConexion()` | Confirma respaldo y migración pendiente; Promise con `{ok, respaldo}` |
| `cancelarMigracion()` | Descarta la solicitud sin escribir ni cambiar la base previa |
| `transaccion(operacion)` | Ejecuta callback síncrono sobre candidata, valida y espera escritura confirmada |
| `consultar(sql, parametros)` | SELECT parametrizado sobre estado confirmado |

`estado` agrega `requiereMigracion` y `destinoMigracion`. Las conexiones pueden devolver `{ok: false, requiereMigracion: true}`: la UI muestra la confirmación, sin tratarlo como éxito.

Los getters `useSQLite`, `tieneArchivo`, `esperaPermiso`, `ocupado` y `hasFSA` permiten consultar el estado sin exponer handles.

B1/B2 reutilizan la exclusión global de operaciones y la escritura verificada de respaldos de migración. `exportarDB()` también rechaza llamadas mientras hay una operación ocupada. La copia parte del SQLite confirmado en memoria, no de una lectura del archivo activo; no incluye formularios pendientes ni cambia el handle. El destino debe ser independiente, identificable con `isSameEntry` y vacío. En carpeta se crea un nombre nuevo tras comprobar que no existe. Seleccionar/cancelar no escribe datos del respaldo; una creación fallida puede dejar un archivo vacío o parcial, que no se borra automáticamente.

La validación usa una instancia SQL propia con `integrity_check`, `foreign_key_check` y `PSA.Esquema.validar`, más consultas de conteo sobre proyectos/tableros/tarjetas/actividad. Cabecera inválida, archivo vacío, páginas incompletas, corrupción y esquema incompatible se diagnostican sin llamar a `preparar` ni `migrar`. Solo el esquema actual 7 se considera compatible en B2; bases antiguas requieren un proceso explícito separado. `_escribirVerificado()` comparte write/close/relectura/igualdad con respaldos previos a migraciones; B1 agrega validación integral antes y después de escribir.

`psa:backup-state` expone `en_curso`, `exitosa`, `cancelada` y `fallida`. El resultado exitoso contiene nombre, ubicación mostrable (no ruta absoluta), tamaño y versión de esquema. No constituye historial persistido ni cambia entidades. Restauración (B3), historial e interfaz (B4) no se implementan en esta entrega.

No se garantiza protección contra un escritor externo que actúe entre comprobación y escritura, ni ante un cierre de resultado ambiguo o daño físico. Un archivo no confirmado no se considera recuperable por el mero hecho de existir; debe validarse nuevamente. No hay restauración/reparación automática ni eliminación de destinos fallidos.

Las operaciones fallidas rechazan su Promise; la UI debe capturar y notificar el error. La cancelación voluntaria del selector no se trata como error.

#### Selección y restauración

1. El usuario invoca `showDirectoryPicker({mode: 'readwrite'})` desde un clic.
2. Se busca `vertex.db` en la carpeta.
3. Si no existe, se pide confirmar la creación de una base vacía, sin copiar la base actual.
4. Se abre una instancia candidata, se habilitan FK y se valida con `quick_check`, versión, columnas, índices y relaciones. El esquema legado requiere confirmación y respaldo, no se actualiza automáticamente al abrir.
5. Solo tras una carga válida, o una escritura inicial exitosa, se reemplaza la conexión activa.
6. Se recuerda `{archivo: FileSystemFileHandle, carpeta: FileSystemDirectoryHandle}` en IndexedDB, base `psa_fs_v1`, store `handles`, clave `vertex_db`.

Las conexiones antiguas que contienen directamente un `FileSystemFileHandle` se normalizan sin exigir una nueva selección. Para ellas se muestra solo el nombre del archivo hasta que el usuario seleccione una carpeta.

En sesiones siguientes se consulta el permiso de lectura/escritura. Si está concedido se carga el archivo; de lo contrario se ofrece reconectar mediante un clic o seleccionar otra carpeta. La denegación permite reintentar, sin abrir automáticamente un segundo selector después de perder la activación del usuario.

Un error en IndexedDB se registra y se muestra: no impide usar una base ya conectada, pero su ubicación podría no recordarse.

#### Escritura confirmada y exclusión de operaciones

A3 agrega comprobación de permiso `readwrite` y lectura/comparación del archivo con el estado confirmado antes de mutar. Los errores de acceso, bloqueo, espacio, lectura y escritura se clasifican sin publicar la candidata. La cancelación de un selector devuelve `cancelado`; un `AbortError` durante Writable es un error de escritura no confirmada, no una cancelación exitosa. Solo la ausencia confirmada seguida de creación autoriza inicializar un SQLite nuevo: un existente vacío se rechaza.

Un permiso revocado sobre el archivo activo ofrece reconexión. `solicitarPermiso()` devuelve `reautorizada: true` después de recuperar acceso, sin reemplazar SQLite en memoria ni limpiar formularios; el guardado requiere reintento. Un handle inválido de IndexedDB o una lectura fallida durante restauración permite volver al selector manual. `conectarArchivo()` usa `showOpenFilePicker` para existentes; `showSaveFilePicker` queda para respaldos.

```text
validar formulario
       |
adquirir exclusión de operación -> emitir psa:db-state (ocupado)
       |
comprobar permisos y bytes del archivo -> clonar SQLite confirmado y ejecutar INSERT / UPDATE / DELETE parametrizado
       |
createWritable -> write -> close
       |
reemplazar instancia confirmada -> liberar exclusión -> renderizar -> notificar éxito
```

Se elimina el debounce de escritura. Mientras se escribe o conecta, se rechazan operaciones concurrentes. La UI deshabilita controles de proyectos y conexión, muestra el estado y registra `beforeunload` para advertir al cerrar.

Si falla la escritura, la candidata se descarta, se intenta abortar el stream y se conservan la instancia confirmada y el formulario para reintentar. No se notifica éxito antes de `close()`.

La comparación previa no sustituye exclusión entre procesos; existe una ventana entre lectura y escritura. Un cierre ambiguo, aborto fallido o interrupción física puede dejar el archivo en un estado no conocido: VERTEX informa fallo pero no restaura ni sobrescribe automáticamente. Puede quedar un archivo vacío tras una creación fallida; se conserva para revisión, no se elimina. Una reautorización recupera acceso, no garantiza integridad del archivo: la comparación se repite al reintentar guardar.

La carga de archivos dañados o incompatibles nunca se convierte silenciosamente en una base vacía. Cancelar o fallar un cambio de ubicación conserva la conexión previa. Al cambiar con éxito, se limpia el formulario; si había datos sin guardar, se pide confirmación previamente.

No hay `localStorage`, fallback JSON ni migración automática de formatos antiguos. Sí existe migración explícita del esquema SQLite, con respaldo y consentimiento. Al reabrir una base vigente no se vuelve a migrar.

Las operaciones relacionales usan una transacción SQL en una candidata y registran actividad antes de persistir. Se validan las FK antes de confirmar; un error revierte o descarta toda la operación. Se vuelven a habilitar FK tras `export()` porque sql.js reinicia pragmas al reabrir la conexión.

Las ediciones de responsables, etiquetas, tableros, listas y tarjetas comparan los campos normalizados con el registro confirmado. Si no hay diferencias, no actualizan `updated_at`, no reescriben relaciones idénticas ni generan un evento; la reasignación idéntica y el orden de listas sin cambios también son no-op. Las operaciones que sí cambian datos siguen registrando actividad dentro de la misma transacción.

### Proyectos: [proyectos.js](../js/proyectos.js)

CRUD con validación de nombre, responsable y fecha de inicio, avance entre 0 y 100, edición cancelable con Esc y confirmación de eliminación. Guardado y eliminación esperan la persistencia y notifican los errores explícitamente.

La tabla filtra por nombre/responsable/división, estado e implementación. CSV exporta solo el subconjunto filtrado, con BOM UTF-8; SQLite exporta toda la base confirmada.

La acción **Tableros** de cada fila abre su catálogo filtrado mediante `PSA.Tableros.abrirProyecto(id)`. Los botones se crean con eventos DOM y no interpolan IDs en código ejecutable. No se modifican campos, cálculos ni contratos del CRUD histórico.

### Tableros: [tableros.js](../js/tableros.js)

IIFE bajo `PSA.Tableros`, cargada antes de `app.js`. Mantiene únicamente selección de tablero y estado efímero del editor; no almacena entidades ni handles.

- Catálogo filtrado por proyecto real, inclusión explícita de archivados, apertura y edición.
- Columnas por lista, nombres libres y categoría funcional; orden de listas activas con `reordenarListas(tableroId, ids)`. La creación de cinco listas iniciales pertenece a `guardarTablero`, no se duplica en la UI.
- Administración local de responsables y etiquetas desde el mismo diálogo de entidades, con búsqueda de catálogo, edición y desactivación/reactivación lógica. No hay autenticación ni cuentas.
- Tarjetas en su lista, detalle/edición, varios responsables y etiquetas, prioridad, fechas, observaciones, completitud y archivo/restauración. Los vencimientos se comparan con el día local; no modifican automáticamente estados del proyecto.
- Búsqueda en memoria por título/descripción y filtros centralizados por responsable, etiqueta, prioridad, etapa y asignación. Buscar o filtrar no modifica registros ni orden.
- Con cualquier filtro activo se deshabilitan el arrastre y los controles de reordenamiento dentro de la etapa, pues los índices parciales no representan la posición persistida. Los movimientos individuales y por lote conservan su API; una selección con tarjetas ocultas requiere activar el control explícito para incluirlas.
- `guardarTablero`, `guardarLista`, `guardarTarjeta` y `archivar` esperan transacción y escritura confirmadas antes de renderizar/notificar. Los errores se registran y se muestran; un guardado fallido conserva el diálogo y sus datos.
- `getTableros`, `getListas`, `getTarjetas`, `getResponsables` y `DB.getProyectos` son las únicas fuentes de datos. La UI no ejecuta SQL, no recrea tablas y no usa localStorage.
- El mismo `<dialog>` nativo cambia sus campos según entidad. Cuenta con etiquetas, título/contexto accesibles, contención de foco, Esc/cancelación con confirmación de descarte y retorno de foco a un elemento existente tras renderizar.
- `PSA.Calendario` deriva las vistas mensual, semanal y de agenda desde tarjetas confirmadas, indexa cada fecha una vez por render, agrupa cada tarjeta por fecha de inicio y/o vencimiento y reutiliza el editor de tarjetas. No persiste ni convierte fechas de calendario a instantes. El calendario usa grupos con nombre accesible, no una grilla ARIA sin su estructura y navegación correspondientes.
- `PSA.Actividad` consulta historial reciente o filtrado por tablero/tarjeta, en páginas de 100 filas; las descripciones se insertan como texto escapado y los botones abren la tarjeta existente cuando aún está disponible.
- `PSA.ReporteTablero` genera una vista previa del reporte por tablero y período, consulta toda la actividad con la paginación existente y abre la impresión nativa para que el usuario elija «Guardar como PDF». La consulta y el documento no escriben datos ni alteran el esquema; el alcance temporal se determina por `created_at` convertido a Buenos Aires. El historial solo refleja los eventos que efectivamente están almacenados.
- `PSA.formatFechaHora()` representa timestamps con zona/UTC en `America/Argentina/Buenos_Aires`; los timestamps históricos sin offset se interpretan como hora civil de Buenos Aires. Como el huso original no fue almacenado, ese supuesto no puede reconstruir el huso del dispositivo que creó el dato. Las fechas puras `YYYY-MM-DD` se conservan sin conversión; el calendario y los vencimientos usan la fecha actual de Buenos Aires.
- Archivados y descendientes de contenedores archivados son de solo lectura. Restaurar un padre no altera marcas propias de hijos. El selector de proyecto se bloquea al editar tablero; una categoría de lista con tarjetas también se bloquea según el contrato existente.
- El estado global de DB bloquea acciones de tablero y editor mientras se escribe. Los atajos históricos no interfieren con el diálogo. Un cambio de base confirmado reinicia selección y filtros; una conexión fallida no los descarta.
- Los controles **Ordenar lista antes/después** solo llaman `reordenarListas`; cambiar una columna de lugar no cambia la lista de sus tarjetas.
- Cada tarjeta ofrece casilla, etapa anterior/siguiente y lista de destino específica. Las acciones direccionales validan límites antes de persistir; el destino se limita a listas activas del tablero actual.
- Cada tarjeta activa ofrece un controlador nativo de arrastre separado de sus botones y campos. Se puede insertar antes/después de otra tarjeta o al final, dentro de una etapa activa del mismo tablero. `moverTarjeta(id, destinoId, posicion)` persiste el movimiento y normaliza las posiciones afectadas en una transacción; la vista solo se actualiza después de la escritura confirmada.
- El arrastre siempre mueve una sola tarjeta, incluso si forma parte de una selección. La barra de selección múltiple conserva sus operaciones; el estado accesible informa qué se arrastra. **Subir/Bajar en la etapa** reordena con el mismo contrato y ofrece una alternativa compatible con teclado. El arrastre HTML nativo está orientado a puntero de escritorio; no se ha implementado ni probado interacción táctil.
- La selección conserva IDs, se ordena por etapa y posición visibles, admite seleccionar toda una etapa y cancelar. Una barra informa la cantidad y ofrece movimiento relativo por tarjeta o un destino común. No se acepta selección vacía, selección archivada ni destino inválido.
- `moverTarjeta` se conserva para el movimiento individual y actualiza solo ese ID en los traslados al final de una etapa; las posiciones de origen y destino no seleccionadas se preservan. `moverTarjetas` valida el lote, tablero único y listas activas antes de mutar, asigna nuevas posiciones únicas contiguas al final de cada destino en orden visual y no cambia las posiciones de tarjetas restantes. Eventos y completitud se escriben dentro de una sola transacción. Un error de validación/escritura no publica cambios parciales. El éxito vuelve a renderizar y limpia selección.
- Los controles explícitos de movimiento por etapa y posición se mantienen como alternativa al arrastre.

### Auditoría de rendimiento y robustez

La prueba sintética Chromium usa 20 tableros, cinco listas por tablero, diez tarjetas por lista y 4000 eventos. En una ejecución local de tres renders completos, el tiempo mediano pasó de 1067,1 ms a 411,9 ms tras indexar los eventos del calendario por fecha; la vista conserva las 2000 apariciones de fechas del conjunto. Es una medición de referencia, no un umbral garantizado en otros dispositivos.

La regresión Node cubre transacciones, rollback, fallos de `write()`/`close()`, migraciones con respaldo, validaciones y operaciones no-op. Exportar SQLite descarga una copia de la base confirmada; no hay restauración automática en la interfaz. La vuelta a una copia exportada requiere una operación manual sobre archivos, con la app cerrada y previa verificación de la copia. No hay garantía absoluta ante daño físico o cierre forzado durante una escritura.

La fase 5 no incluye Mis tareas, calendario ni historial visual. La actividad relacional sigue escribiéndose dentro de las transacciones. El avance de proyectos sigue siendo manual. Las etiquetas se muestran en distintivos flexibles; no se limita la cantidad máxima por tarjeta.

#### Validación de la interfaz de fases 3, 4 y 5

[tests/tableros.browser.js](../tests/tableros.browser.js) no se incluye en la aplicación. Ejecutarlo **solo en una página de prueba sin base real conectada**; rechaza una conexión activa. Usa SQLite real, archivos en memoria e IndexedDB simulado. No solicita permisos ni escribe archivos de usuario.

En la consola del navegador de esa página aislada:

```javascript
await new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = 'tests/tableros.browser.js';
  script.onload = resolve;
  script.onerror = reject;
  document.head.appendChild(script);
});
const resultado = await probarInterfazTableros();
console.log(resultado.resultados); // 42 comprobaciones; una excepción indica fallo.
```

La prueba usa eventos DOM reales y el diálogo del navegador: CRUD, asociaciones, orden, validación, escape HTML, retraso de cierre, error/reintento, archivo/restauración, estados vacíos y regresión de filtros/dashboard/CSV/SQLite/Esc. Los errores de validación y disco que aparecen en consola son intencionales.

Para verificar una recarga real mediante automatización, conservar fuera de la página `resultado` y `Array.from(window.__archivoPruebaTableros.datos)`, recargar, volver a cargar el script, ejecutar `await prepararPruebaTableros(bytes)` y luego `verificarReaperturaTableros(resultado)`: agrega seis comprobaciones de datos, relaciones, orden y reconstrucción del Kanban desde el binario. Al terminar, recargar para retirar todos los dobles de prueba. La autorización/reconexión de handles reales del sistema operativo sigue siendo una comprobación manual.

Después de la reapertura, `await verificarDisenoTableros()` comprueba nombres de 200 caracteres, desborde, columnas, diálogo, grilla y checkbox al ancho actual; restaura los nombres originales de la base sintética al terminar. Se ejecutó a 390, 768 y 1280 px (cinco comprobaciones por tamaño). Adicionalmente se verificaron Shift+Tab, Esc con descarte rechazado y Esc con descarte confirmado/retorno de foco mediante teclas del navegador.

`await verificarCambioBaseTableros()` agrega cuatro comprobaciones sobre cancelación, archivo inválido, reinicio de selección al cambiar y recuperación sin mezcla al volver a la base sintética original. El script completo suma 67 comprobaciones aprobadas, además de las tres verificaciones de teclado.

La corrección de movimiento se valida con `await probarMovimientoTarjetas()`: 26 comprobaciones de UI para límites, movimiento individual y a destino específico, seleccionar/deseleccionar, selección por etapa, movimiento relativo en ambas direcciones, orden/posiciones relativas, tarjetas que permanecen, falta de selección y error/reintento atómico. Devuelve el binario aislado y las ubicaciones/posiciones esperadas; tras recargar y cargar el helper, `await prepararPruebaTableros(resultado.archivo)` y `verificarReaperturaMovimiento(resultado)` comprueba que los movimientos y el orden persisten.

La fase 5 se valida con `await probarFase5Tableros()`: administración local de responsables/etiquetas, asignaciones múltiples, prioridad crítica, búsqueda por título/descripción y mayúsculas, filtros individuales/combinados, estado sin resultados, posiciones persistidas, arrastre deshabilitado con filtros y selección oculta con confirmación explícita. Devuelve los IDs del tablero, catálogo y etiquetas; se ejecutó en navegador aislado con base sintética.

El DnD se valida con `await probarArrastreTarjetas()`: comprueba el control de inicio, inserción intermedia, reordenamiento dentro de lista, extremos, rechazo intertablero, cancelación, alcance individual con selección múltiple, error/reintento de escritura, orden/posiciones y alternativa de teclado. Devuelve `{archivo, ubicaciones, ordenListas, tableroId, proyectoId}`; tras recargar, `await prepararPruebaTableros(resultado.archivo)` y `verificarReaperturaArrastre(resultado)` comprueban la persistencia. La suite envía eventos `DragEvent` en Chromium con una base sintética; no simula interacción física ni táctil.

Los controles y columnas también se midieron a 390, 768 y 1280 px: no provocan overflow horizontal de documento/tarjeta y el desplazamiento horizontal queda confinado al Kanban.

La regresión de las fases 3 y 4 ejecutó 42 comprobaciones de interfaz, 26 de movimiento y 25 de arrastre; el diseño Kanban se midió a 390, 768 y 1280 px. La automatización de puntero disponible no produjo eventos de entrada/soltado, por lo que no se registra como prueba de ratón físico; queda recomendada la verificación manual en el navegador de destino.

### Panel de control: [dashboard.js](../js/dashboard.js)

Vista principal de solo lectura, actualizada por `PSA.renderTodo()` tras cada cambio confirmado. Consulta datos por las APIs existentes (`DB.getProyectos`, `Trabajo.getTableros/getTarjetas/getActividad`) y reutiliza el clasificador `Calendario.seguimiento`; no añade esquema, caché ni escrituras.

Métricas de tarjetas:

- Tableros activos asociados a proyectos activos y tarjetas activas (tarjeta, lista, tablero y proyecto no archivados).
- Pendientes y en curso se identifican por la categoría funcional de la lista, excluyendo completadas; otras categorías se presentan aparte. No se comparan nombres libres de etapa.
- Completadas usan la marca explícita `tarjetas.completada`.
- Prioridades cuentan tarjetas activas por valor interno; `Urgente` se presenta como Crítica. La lista de Crítica/Alta muestra tareas abiertas y enlaza al editor existente.
- Vencimientos usan la misma ventana local del calendario: hoy es el día local actual; próximos siete días incluye hoy y los seis siguientes; atrasadas son anteriores a hoy. Se excluyen tarjetas completadas y sin vencimiento del conteo de atrasadas. La lista muestra hasta diez tareas vencidas o por vencer.
- Progreso por tablero incluye todas las tarjetas activas del tablero en el denominador: `completadas / tarjetas activas × 100`, redondeado al entero más cercano. También expone pendientes (categoría funcional `pendiente`) y abiertas. Sin tarjetas, muestra estado vacío, no porcentaje.
- Actividad reciente presenta hasta seis filas de `actividad`, con snapshot del título, hora local, tablero y enlace a tarjeta/tablero cuando están disponibles. Solo consulta; no emite eventos.

Un archivo no conectado muestra estado no disponible, no cifras cero. Los errores de consulta general ocultan los valores potencialmente obsoletos; un error exclusivo de actividad se informa sin inventar eventos ni descartar las demás métricas válidas.

Accesos rápidos reusan las pestañas y el único editor existente. Crear tarjeta exige seleccionar tablero y etapa activa. No se ofrece «Mis tareas»: la aplicación no dispone de autenticación. Las pestañas admiten flechas, Home y End y sincronizan `aria-selected`, `tabindex` y la vista asociada.

En la página aislada anterior, ejecutar `await probarFase7Dashboard()` para validar el estado sin base conectada, ausencia de proyecto/tablero/etapas, conteos y filtros de archivo, calendario de vencimientos, alias de prioridad, progreso con 0/20/100 % y tablero vacío, actividad y sus errores, accesos rápidos, actualización tras guardar, navegación y conservación del orden. La ejecución final aprobó 28 comprobaciones. El responsive del panel y las grillas de métricas se verificaron a 390, 768 y 1280 px, sin desbordamiento de documento.

Los indicadores históricos de proyecto se mantienen y se calculan sobre todos los proyectos, independientemente de los filtros:

- Total y cantidades en curso, completados y demorados.
- Avance promedio.
- Porcentaje cumplido en término sobre proyectos distintos de pendiente de evaluación.
- Cinco categorías de cumplimiento y seis niveles de implementación.
- Tabla de suspendidos con responsable y observaciones.

Estado, cumplimiento y avance son ingresados manualmente; no se deducen automáticamente de las fechas ni se confunden con el progreso de tarjetas.

### Bootstrap y utilidades: [app.js](../js/app.js)

Define `PSA.escapeHtml`, `formatFecha`, `genId`, `toast`, navegación y `renderTodo`. Inicializa la BD, escucha `psa:db-state` y centraliza los controles de conexión mediante `gestionarConexionDB(elegirCarpeta)`.

## Modelo de datos

El DDL canónico está en [migraciones.js](../js/migraciones.js). La tabla `proyectos` conserva:

- `id`: TEXT PRIMARY KEY.
- `nombre`, `responsable`: TEXT NOT NULL.
- `division`, `inicio`, `meta`, `fin`: TEXT.
- `estado`, `implementacion`, `cumplimiento`: TEXT con valores iniciales.
- `avance`: INTEGER, limitado en el formulario.
- `objetivo`, `resultado`, `observaciones`: TEXT.
- `descripcion`, `tecnologias_principales`: TEXT NOT NULL DEFAULT `''`, opcionales en la ficha.
- `created_at`, `updated_at`: fechas de creación y última modificación.

El esquema 1 agrega descripción, prioridad, archivo y vínculo opcional de responsable a proyectos; el esquema 7 agrega tecnologías principales y la ficha expone ambos textos opcionales. El esquema 2 agrega `tarjeta_responsables` (relación M:N) y el indicador `etiquetas.archivado`; la migración copia los vínculos existentes de `tarjetas.responsable_id` sin quitar esa columna histórica. El esquema 3 agrega `actividad.tarjeta_titulo`, rellenándolo con el título actual de las tarjetas para dar contexto a eventos ya existentes. Los responsables y etiquetas se desactivan de forma lógica para preservar asignaciones anteriores. Las tarjetas mantienen prioridad SQLite histórica `Urgente` como valor interno compatible, que la interfaz presenta como **Crítica**; la prioridad predeterminada sigue siendo `Media`. Las fechas se almacenan como texto local `YYYY-MM-DD`; búsquedas de vencimiento comparan valores ISO por día, sin UTC. Los valores se envían mediante parámetros SQL; los identificadores provienen de constantes internas. No se crean vistas SQL.

## Decisiones y límites

- **Sin backend:** conserva la portabilidad y el acceso local. No permite acceder a una carpeta escribiendo su ruta: el navegador exige autorización mediante un selector y no revela la ruta absoluta.
- **IIFEs y namespace PSA:** ejecución sin módulos ES ni servidor obligatorio.
- **SQLite en memoria:** cada cambio escribe una imagen completa. La candidata evita mostrar cambios no confirmados, con un costo adicional de memoria proporcional al tamaño de la base.
- **Un escritor por base:** no hay coordinación entre pestañas, usuarios o programas externos. No editar el archivo simultáneamente desde otra instancia.
- **Cambiar no es trasladar:** seleccionar otra carpeta abre su propia base, sin fusionar datos. Para trasladar, exportar una copia, ubicarla como `vertex.db` en destino y seleccionar esa carpeta.
- **Disponibilidad:** Chrome/Edge con API habilitada, en HTTPS, localhost o archivo local compatible. No se promete soporte Firefox.
- **CDN:** se necesita acceso al JavaScript y WASM de sql.js; si fallan, se bloquea el uso sin fallback.
- **Seguridad:** escape HTML de textos, parámetros SQL y permisos del navegador. Los proyectos no se transmiten a servidores. No hay autenticación ni roles.
- **Cierre:** el navegador puede advertir sobre una operación en curso; no puede garantizarse persistencia frente a cierre forzado, caída del sistema o fallo físico. Mantener respaldos.

### Content Security Policy y eventos

La SPA activa declara en `index.html`:

```text
default-src 'self';
script-src 'self' https://cdnjs.cloudflare.com 'wasm-unsafe-eval';
style-src 'self';
img-src 'self';
font-src 'self';
connect-src https://cdnjs.cloudflare.com;
object-src 'none';
base-uri 'self';
form-action 'self'
```

Los scripts propios salen de `self`; cdnjs se limita al script de sql.js 1.10.2 y a la carga del archivo WASM. `wasm-unsafe-eval` habilita compilación WebAssembly en los navegadores compatibles, sin permitir `eval` o `new Function`. No se usan `unsafe-inline` ni `unsafe-eval`. Imágenes y fuentes no necesitan orígenes externos. No se declaran `frame-src` ni `report-uri` porque la aplicación no los utiliza.

El requisito histórico de File System Access API Chrome/Edge ≥ 86 no garantiza soporte de `wasm-unsafe-eval`; se requiere un navegador que implemente esa fuente CSP. La validación se ejecutó en Chromium compatible.

`frame-ancestors` no se admite en la directiva CSP de una etiqueta `<meta>`. En despliegue HTTP(S), el servidor debe enviar la política como encabezado e incluir `frame-ancestors 'none'` (o el origen de embedding aprobado); abrir la app como archivo local no permite configurar ese encabezado.

Los 19 handlers inline de la SPA activa se reemplazaron por listeners de `app.js` y `data-action`; la navegación usa delegación sobre `data-view`. Los módulos de vistas conservan listeners de ciclo de vida registrados una sola vez. Las barras dinámicas son elementos `<progress>` nativos y clases CSS. Para los colores configurables, `tableros.js` valida `#RRGGBB` y añade una única regla por color a una `CSSStyleSheet` construida y adoptada por el documento. No consulta `cssRules` de `css/styles.css` ni de ninguna hoja importada: cargar una hoja local con `<link>` no garantiza acceso CSSOM, especialmente con orígenes opacos `file://`. Los colores siguen siendo clases, sin atributos `style`, y la CSP permanece intacta.

`_claseColor()` mantiene una referencia privada a la hoja construida y captura errores de construcción, adopción e inserción. Un fallo conserva las clases base y no interrumpe el renderizado de catálogos, tarjetas o tableros; se emite un aviso y se permite reintentar. `probarColoresCSSOM()` reproduce con mocks el acceso restringido de la hoja importada y el fallo de inserción de la hoja propia: 31 comprobaciones (18 de fase 5, 7 de seguridad y 6 específicas) aprobadas en Chromium. Esta reproducción no certifica todas las políticas locales de Chrome/Edge.

`gestion_proyectos_psa.html` conserva 12 handlers y un bloque inline como documento histórico independiente; no es cargado por `index.html` y no está cubierto por la CSP de la SPA.

## Verificación

[tests/db.test.cjs](../tests/db.test.cjs) usa el runner incorporado de Node.js 22+ y los archivos `tests/vendor/sql.js/1.10.2/sql-wasm.js` y `sql-wasm.wasm`. La versión local es sql.js 1.10.2, idéntica a producción. Node inicializa el motor con el binario WASM leído del disco: no hace `fetch`, no contacta cdnjs y no requiere Internet una vez que estos archivos están presentes. Los handles e IndexedDB son simulados y todas las bases son sintéticas; la suite no lee ni modifica `db/vertex.db`. La ejecución de fase 8 aprobó **38 pruebas**, incluidas migración/rollback, actividad y operaciones idempotentes.

```powershell
node --test tests\db.test.cjs
```

No se necesita `npm install`: la copia versionada está en `tests/vendor/sql.js/1.10.2/` e incluye la licencia del paquete. Para comprobar que el archivo de pruebas no contiene referencias de red: `rg -n 'cdnjs|https?://|fetch' tests/db.test.cjs`; no debe producir resultados. Si se actualiza sql.js, actualizar los archivos locales, mantener la misma versión que `index.html` y revisar este procedimiento. Las pruebas browser siguen usando una página aislada con la aplicación; al cargarla con `index.html`, el CDN de producción continúa siendo necesario.

Cubre CRUD y reapertura, binario SQLite, espera de cierre, exclusión de operaciones, errores de escritura y cierre, reintento, cancelación, archivos corruptos o incompatibles, creación confirmada, conexiones antiguas, permisos denegados, SQL parametrizado, exportación, operaciones no-op y errores de motor/IndexedDB/API. Los permisos nativos requieren además comprobación en Chrome/Edge.

Las pruebas DOM en Chromium aprobaron: interfaz de fase 3, movimientos, arrastre y fases 5, 6 y 7: **42, 26, 25, 18, 25 y 28 comprobaciones**. La fase 6 incluye la validación estructural ARIA del calendario; la fase 7 cubre conteos, archivos, fechas, prioridad, barra de progreso (0/20/100 y tablero vacío), errores, accesos rápidos, actualización al guardar, navegación por teclado y preservación del orden. Las vistas mensual, semanal y agenda se midieron a 390, 768 y 1280 px; no hay desbordamiento de página ni grilla tras corregir los nombres largos de días.

## Evolución propuesta

El [análisis de evolución visual](evolucion-visual.md) conserva la matriz histórica de brechas sobre la línea base (`user_version=0`) y registra el estado de las fases 2 a 8. El esquema vigente es 7. Mis tareas y el historial visual ampliado de proyectos permanecen pendientes. Ver [migraciones y límites de esta entrega](migraciones.md).


### Selección de respaldos para validación y restauración

La interfaz utiliza el selector HTML nativo (`input[type=file]`) para recibir un objeto `File` y leerlo mediante `arrayBuffer()`. La validación SQLite se realiza por contenido, no por extensión. Este flujo evita depender de que `showOpenFilePicker()` entregue un `FileSystemFileHandle` en todos los entornos Chromium. La restauración sigue requiriendo `showDirectoryPicker()` para crear un archivo nuevo; no se otorgan ni simulan permisos persistentes de escritura sobre el archivo de origen.


### Presentación compacta de tarjetas Kanban

Las tarjetas muestran permanentemente el título, prioridad, responsables y vencimiento. La fecha de inicio, etiquetas y estados secundarios se agrupan en un panel nativo `details`. Las acciones de historial, edición, orden, movimiento y archivado se agrupan en un menú contextual `details`, con cierre al hacer clic fuera o pulsar Escape. El selector de destino específico se despliega bajo demanda. El control `.work-drag-handle` sigue siendo el único origen de drag and drop; la casilla de selección permanece independiente.


### Presentación compacta de etapas

`js/tableros.js` renderiza cada etapa con una cabecera que contiene nombre, conteo visible y categoría. Las operaciones de edición, reordenamiento, selección múltiple y archivado se mantienen en el menú contextual `.work-list-menu`; sus botones reutilizan las acciones de negocio existentes. El menú se despliega dentro del flujo del encabezado, evitando depender de capas posicionadas fuera del contenedor Kanban con desplazamiento horizontal. La creación de tarjetas queda como acción persistente al pie de la columna.
