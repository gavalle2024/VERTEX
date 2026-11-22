# Seguimiento e historial de tarjetas

**Fecha:** 2026-11-12. **Esquema:** 4. Implementación local pendiente de revisión; no aplicada a producción.

## Objetivo y funcionamiento

Registrar solicitudes, tareas pendientes, realizados y novedades por tarjeta, sin abandonar el Kanban. **Ver historial** conserva su icono, etiqueta y `data-accion="historial-tarjeta"`; ahora abre **Seguimiento de tarjeta** en **Historial de actividad**. El indicador **N pendientes** abre la pestaña **Seguimiento**.

Tipo y estado son independientes. Una Solicitud puede cambiar de Pendiente a En curso y Realizado sin convertirse en otro registro. El indicador cuenta exclusivamente Pendiente/En curso y se oculta en cero. Las modificaciones, creación y eliminación lo actualizan después de persistir correctamente.

## Arquitectura

- `js/migraciones.js`: migración aditiva 3 → 4 y validación de esquemas históricos/vigente.
- `js/trabajo.js`: CRUD, validaciones, idempotencia, consultas paginadas y eventos transaccionales.
- `js/seguimiento.js`: diálogo, pestañas, formulario, confirmaciones, paginación y foco.
- `js/tableros.js`: apertura desde la acción existente e indicador; movimientos, acordeón y menús intactos.
- `js/actividad.js`: resumen de los nuevos eventos. El historial global sigue disponible.
- `js/app.js`: refresco posterior a operaciones confirmadas y reinicio tras cambio de conexión confirmado.
- `index.html` y `css/styles.css`: diálogo accesible y estilos propios en ambos temas.

La UI usa exclusivamente `PSA.Trabajo`. `PSA.DB.transaccion()` guarda entidad y auditoría en una candidata y solo publica después de `write()` y `close()`. No hay dependencias, backend ni persistencia alternativa. El protocolo de permisos, comparación de bytes, respaldo y conexión no cambió.

## Tabla seguimiento_tarjeta

| Campo | Tipo | Restricciones y significado |
|---|---|---|
| `id` | TEXT | PK, NOT NULL; generado con `PSA.genId()` |
| `tarjeta_id` | TEXT | NOT NULL, FK a `tarjetas(id)`, ON DELETE RESTRICT |
| `clave_creacion` | TEXT | NOT NULL, UNIQUE; intento lógico de creación |
| `fecha` | TEXT | NOT NULL; CHECK de longitud/formato AAAA-MM-DD; fecha real validada en API |
| `tipo` | TEXT | NOT NULL, CHECK: Solicitud, Tarea pendiente, Realizado o Novedad |
| `descripcion` | TEXT | NOT NULL, CHECK no vacía tras trim; API admite hasta 1.000.000 caracteres |
| `estado` | TEXT | NOT NULL, CHECK: Pendiente, En curso, Realizado o Cancelado |
| `vencimiento` | TEXT | NOT NULL, por defecto ''; vacío o formato AAAA-MM-DD; fecha real validada en API |
| `created_at` | TEXT | NOT NULL, UTC ISO 8601 generado por SQLite |
| `updated_at` | TEXT | NOT NULL, UTC ISO 8601; solo cambia en modificación efectiva |

Índices explícitos: `idx_seguimiento_tarjeta_fecha(tarjeta_id,fecha DESC,created_at DESC,id)` y `idx_seguimiento_tarjeta_estado(tarjeta_id,estado)`. También están los índices implícitos de PK y UNIQUE.

Relación tarjeta 1:N registros. No se guarda lista/tablero en el registro: esas relaciones se resuelven desde la tarjeta. Moverla de etapa no cambia ni pierde seguimiento. La aplicación no permite trasladar tarjetas entre tableros; esta entrega no agrega esa operación. Las tarjetas se archivan, no se borran físicamente.

No se agregan campos de usuario creador/modificador porque VERTEX no autentica personas. Los eventos conservan el identificador de instalación existente (`Instalación local`), sin presentarlo como identidad humana.

## Migración 3 → 4

Crea únicamente la tabla y los dos índices y actualiza `PRAGMA user_version=4`. No reconstruye tablas, altera datos históricos ni crea eventos artificiales. Se conserva `validarV3()` y el recorrido 0 → 1 → 2 → 3 → 4. Los índices esperados de v2/v3 permanecen separados de los nuevos.

Para archivos existentes, `preparar()` devuelve migración pendiente. Continúa el flujo existente de consentimiento, respaldo exacto verificado, comparación del original y activación solo después de escribir correctamente la candidata. Cancelar o fallar no sustituye la conexión confirmada. Las bases nuevas sintéticas nacen en v4. No hay downgrade automático.

No se cambian ubicación, almacenamiento, permisos ni pragmas de journal/WAL. Durante esta implementación no se abrió, leyó ni migró `db/vertex.db` ni sus auxiliares. La autorización del desarrollo no autoriza una migración productiva.

## API

- `guardarSeguimiento({tarjeta_id,fecha,tipo,descripcion,estado,vencimiento?,clave_creacion?})`: crea y devuelve ID. La UI genera una clave estable al abrir un formulario nuevo y la conserva al reintentar.
- `guardarSeguimiento({id,tarjeta_id,...campos})`: actualiza el mismo registro; no admite cambiarlo de tarjeta. Una edición idéntica no cambia `updated_at` ni genera evento.
- `eliminarSeguimiento(id,tarjetaId)`: valida pertenencia y actividad de tarjeta/contenedores; elimina solo esa fila y conserva snapshot en auditoría.
- `getSeguimiento(tarjetaId,{limite=50,desde=0})`: consulta parametrizada, máximo 200 por llamada; orden por fecha, creación e ID descendentes.
- `getTarjetas()`: incluye `seguimiento_pendientes` mediante el índice por tarjeta/estado. No altera completitud ni avance de proyectos.

Reenviar una creación con la misma clave y valores devuelve el mismo ID sin nueva fila/evento. Reutilizarla con valores distintos se rechaza. Se pueden crear deliberadamente registros similares con claves distintas. La UI bloquea doble envío de inmediato; se conserva el bloqueo global de operaciones concurrentes.

Las escrituras exigen tarjeta, lista, tablero y proyecto activos. Los archivados permanecen consultables en solo lectura. Las fechas manuales son locales, no instantes UTC. El vencimiento es opcional; no se impone una relación de orden con la fecha del registro no solicitada por el usuario.

## Historial automático

Se reutiliza `actividad`, sin una segunda tabla de eventos ni cambios a su esquema:

| Evento | Operación |
|---|---|
| `seguimiento_creado` | Una creación confirmada |
| `seguimiento_modificado` | Una edición efectiva, incluidos cambios de estado/campos |
| `seguimiento_eliminado` | Eliminación confirmada de una fila operativa |

`detalle` es JSON con `registro_id`, `anterior`, `actual` y, para creación/edición, `cambios`. El snapshot conserva tipo, estado, fecha, descripción y vencimiento. No hay FK desde actividad hacia una fila eliminable de seguimiento.

Cambiar estado y descripción en la misma edición genera **un** evento, no otro registro ni eventos equivalentes. Los cambios de tarjeta existentes siguen registrados por sus funciones actuales. El modal consulta los mismos eventos y reutiliza `PSA.Actividad.resumir`; no escribe al consultar.

El historial muestra valores anterior/nuevo cuando ya están presentes en el evento. No inventa valores anteriores ni atribuciones para registros antiguos que no los contengan. Muestra fecha/hora local a partir del timestamp UTC y el actor realmente almacenado.

## Interfaz

Diálogo nativo con nombre/título accesibles, dos pestañas con roles, controles ARIA, flechas/Inicio/Fin, foco visible y devolución de foco al cerrar. Las confirmaciones de eliminación y descarte son paneles internos: no usan alert/confirm/prompt. El editor existente de tarjetas no se duplica.

Formulario: fecha local actual modificable, tipo obligatorio, descripción multilínea obligatoria, estado Pendiente y vencimiento opcional. Con errores se conservan campos e intento lógico de creación. Durante el guardado se bloquean edición y cierre; al confirmar se actualizan listas, historial e indicador. Las descripciones se escapan con `PSA.escapeHtml()`.

Registros de 50 en 50 y actividad de 100 en 100, con scroll interno y tema claro/oscuro mediante las variables existentes. El número de pendientes de seguimiento no se mezcla con el estado de la tarjeta.

## Archivos

Creados: `js/seguimiento.js`, `docs/seguimiento-tarjetas.md`.

Modificados: `index.html`, `css/styles.css`, `js/migraciones.js`, `js/trabajo.js`, `js/tableros.js`, `js/actividad.js`, `js/app.js`, `tests/db.test.cjs`, `tests/tableros.browser.js`, `README.md`, `docs/arquitectura.md`, `docs/migraciones.md`, `docs/cambios.md`.

## Pruebas ejecutadas y resultados

Todas las bases son sintéticas y los handles/IndexedDB simulados. El motor Node es SQLite real de sql.js 1.10.2 local.

- `node --test tests/db.test.cjs`: **109 aprobadas, 0 fallidas**. Cinco pruebas específicas de seguimiento/migración; regresiones de permisos, respaldos, transacciones, FK, esquema y persistencia.
- `node --check`: módulos modificados, incluido `js/tableros.js`, y suite browser; correctos. `git diff --check`: correcto.
- Chromium `probarSeguimientoTarjeta()`: **31** comprobaciones; cuatro tipos/estados, doble envío, validaciones, reintento, indicador, anterior/nuevo, confirmación interna, aislamiento, 55 registros paginados y solo lectura.
- Regresión Chromium: acordeón **17**, interfaz **79**, movimientos **18**, fase 5 **18**, DnD **22**, auto-scroll **218** (incluye comprobaciones por cuadro), calendario/historial **25**, CSSOM **31**, dashboard **28**, A3 **27**, B1/B2 **14**, B3/B4 **8**, tema **6**, objetivos **31**.
- Capturas/medidas en **1280 y 390 px**, ambos temas: sin desborde horizontal y con scroll interno. La cabecera se aisló de los estilos globales después de inspeccionar las capturas.
- Consola: únicamente el 404 previo de `favicon.ico`; sin otras solicitudes fallidas ni excepciones no controladas.

Fixtures reparados: versiones vigentes no fijadas en 3; fixtures históricos sin la tabla nueva; fase 5 no busca un botón retirado; B3 usa su carpeta simulada sin invocar un selector nativo.

## Decisiones, problemas y pendientes

- Revisión y autorización de despliegue y migración productiva pendientes. Sin commit, push ni cambios remotos.
- Usuarios/autenticación no existen en VERTEX; no se simulan.
- Selectores y permisos reales de File System Access, lector de pantalla físico y gesto DnD nativo requieren validación manual en destino; los mocks no los certifican.
- No se agregó sincronización ni soporte de escritores concurrentes; siguen vigentes los límites de almacenamiento existentes.
- No se ofrece traslado entre tableros ni recuperación automática de un archivo con fallo de cierre ambiguo.