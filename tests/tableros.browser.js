'use strict';

// Cargar únicamente en una página de prueba sin base conectada, nunca en la sesión de uso.
window.prepararPruebaTableros = async function (datos = []) {
  if (PSA.DB.ocupado) {
    await new Promise(resolve => {
      const terminado = event => {
        if (event.detail.ocupado) return;
        window.removeEventListener('psa:db-state', terminado);
        resolve();
      };
      window.addEventListener('psa:db-state', terminado);
    });
  }
  if (PSA.DB.tieneArchivo) throw new Error('Use una página sin base conectada para ejecutar esta prueba.');
  const store = new Map();
  Object.defineProperty(window, 'indexedDB', { configurable: true, value: {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          close() {},
          transaction() {
            const tx = { objectStore: () => ({
              put(value, key) { store.set(key, value); queueMicrotask(() => tx.oncomplete()); return {}; },
              get(key) {
                const result = { result: store.get(key) };
                queueMicrotask(() => { if (result.onsuccess) result.onsuccess(); if (tx.oncomplete) tx.oncomplete(); });
                return result;
              }
            }) };
            return tx;
          }
        };
        req.onsuccess();
      });
      return req;
    }
  } });
  const file = {
    kind: 'file', name: 'vertex.db', datos: new Uint8Array(datos), fallo: false, falloCierre: false,
    permiso: 'granted', abortos: 0, escrituras: 0,
    async isSameEntry(otro) { return this === otro; },
    async queryPermission() { return this.permiso; },
    async requestPermission() { return this.permiso; },
    async getFile() {
      if (this.errorLectura) throw this.errorLectura;
      const bytes = this.datos.slice();
      return { arrayBuffer: async () => bytes.buffer };
    },
    async createWritable() {
      if (this.errorWritable) throw this.errorWritable;
      const archivo = this;
      let bytes;
      return {
        async write(data) {
          if (archivo.errorEscritura) throw archivo.errorEscritura;
          if (archivo.fallo) throw new Error('Disco sin espacio (prueba aislada)');
          bytes = data.slice();
        },
        async close() {
          if (archivo.esperar) await archivo.esperar;
          if (archivo.falloCierre) throw new Error('Error al cerrar el archivo (prueba aislada)');
          archivo.datos = bytes;
          archivo.escrituras++;
        },
        async abort() { archivo.abortos++; bytes = undefined; }
      };
    }
  };
  window.__archivoPruebaTableros = file;
  let existe = datos.length > 0;
  window.showDirectoryPicker = async () => ({
    kind: 'directory', name: 'Prueba aislada', async getFileHandle(nombre, opciones) {
      if (!existe && !opciones?.create) throw new DOMException('No existe', 'NotFoundError');
      existe = true;
      return file;
    }
  });
  window.confirm = () => true;
  await PSA.gestionarConexionDB();
  if (!PSA.DB.tieneArchivo) throw new Error('No se conectó la base de prueba.');
};

window.probarModalProyectos = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  PSA.cambiarTab('v-proyectos', 'v-proyectos');

  const vista = document.getElementById('v-proyectos');
  const dialogo = document.getElementById('proyecto-dialog');
  const botonNuevo = vista.querySelector('[data-action="project-new"]');
  const nombre = document.getElementById('p-nombre');
  const responsable = document.getElementById('p-responsable');
  const inicio = document.getElementById('p-inicio');
  const descripcion = document.getElementById('p-descripcion');
  const tecnologias = document.getElementById('p-tecnologias-principales');
  const guardar = dialogo.querySelector('[data-action="project-save"]');
  const cancelar = dialogo.querySelector('[data-action="project-clear"]');
  const error = document.getElementById('proyecto-error');
  const file = window.__archivoPruebaTableros;
  const esperar = () => new Promise(resolve => setTimeout(resolve, 50));
  const idsCampos = [
    'p-nombre', 'p-responsable', 'p-division', 'p-inicio', 'p-meta', 'p-fin',
    'p-estado', 'p-avance', 'p-implementacion', 'p-cumplimiento', 'p-objetivo',
    'p-descripcion', 'p-tecnologias-principales', 'p-resultado', 'p-observaciones'
  ];

  check(vista.querySelectorAll('.card').length === 1 && !vista.querySelector('#p-nombre') &&
    !!botonNuevo && botonNuevo.textContent.trim() === '+ Nuevo proyecto' && !dialogo.open,
  'La vista Proyectos muestra el listado y el botón, no la ficha de creación');
  check(idsCampos.every(id => dialogo.querySelector('#' + id)) &&
    dialogo.querySelectorAll('.grid input, .grid select, .grid textarea').length === idsCampos.length,
  'El modal reutiliza todos los campos actuales de la ficha');

  const temaAnterior = document.documentElement.dataset.theme;
  botonNuevo.click();
  check(dialogo.open && document.getElementById('project-dialog-title').textContent === 'Nuevo proyecto' &&
    document.activeElement === nombre && document.getElementById('p-avance').value === '0' &&
    document.getElementById('p-estado').value === 'En curso',
  'Nuevo proyecto abre el modal con los valores predeterminados y foco en el nombre');
  const fondoClaro = getComputedStyle(dialogo).backgroundColor;
  PSA.Tema.aplicar('dark', false);
  const fondoOscuro = getComputedStyle(dialogo).backgroundColor;
  check(fondoClaro !== fondoOscuro, 'El modal adapta sus colores entre los temas claro y oscuro');
  PSA.Tema.aplicar(temaAnterior, false);

  if (innerWidth <= 600) {
    const rect = dialogo.getBoundingClientRect();
    check(getComputedStyle(dialogo.querySelector('.grid')).gridTemplateColumns.split(' ').length === 1 &&
      rect.left >= 0 && rect.right <= innerWidth && getComputedStyle(dialogo).overflowY === 'auto',
    'El modal móvil usa una columna, cabe en pantalla y permite desplazamiento interno');
  }

  nombre.value = 'Cancelado sin persistir';
  cancelar.click();
  check(!dialogo.open && PSA.DB.getProyectos().length === 0,
    'Cancelar con el botón de la ficha cierra el modal sin guardar');

  botonNuevo.click();
  nombre.value = 'Escape sin persistir';
  dialogo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  check(!dialogo.open && PSA.DB.getProyectos().length === 0,
    'Escape cancela la ficha nueva sin guardar');

  botonNuevo.click();
  cancelar.click();
  check(!dialogo.open && PSA.DB.getProyectos().length === 0,
    'El botón de cierre cancela la creación sin guardar');

  botonNuevo.click();
  guardar.click();
  await esperar();
  check(PSA.DB.getProyectos().length === 0 &&
    document.getElementById('toast').textContent.includes('nombre del proyecto es obligatorio') &&
    dialogo.open,
  'La validación de nombre mantiene el modal abierto y no crea proyectos');
  check(!error.hidden && error.textContent.includes('nombre del proyecto es obligatorio') &&
    document.activeElement === error && error.getClientRects().length > 0,
  'La validación es visible y accesible dentro del modal');
  const nombreProyecto = 'Proyecto creado desde el modal';
  nombre.value = nombreProyecto;
  guardar.click();
  await esperar();
  check(PSA.DB.getProyectos().length === 0 &&
    document.getElementById('toast').textContent.includes('responsable es obligatorio'),
  'La validación de responsable se conserva');
  responsable.value = 'Responsable sintético';
  guardar.click();
  await esperar();
  check(PSA.DB.getProyectos().length === 0 &&
    document.getElementById('toast').textContent.includes('fecha de inicio es obligatoria'),
  'La validación de fecha de inicio se conserva');
  inicio.value = '2026-01-15';
  descripcion.value = 'Detalle conservado\nal reintentar';
  tecnologias.value = 'SQLite\nJavaScript';
  const bytesAntes = file.datos.slice();
  file.falloCierre = true;
  guardar.click();
  await esperar();
  check(dialogo.open && nombre.value === nombreProyecto && responsable.value === 'Responsable sintético' &&
    inicio.value === '2026-01-15' && descripcion.value === 'Detalle conservado\nal reintentar' &&
    tecnologias.value === 'SQLite\nJavaScript' && !guardar.disabled && !error.hidden &&
    error.textContent.includes('No se guardó el proyecto:') &&
    !document.getElementById('toast').textContent.includes('correctamente') &&
    PSA.DB.getProyectos().length === 0 &&
    bytesAntes.every((byte, i) => file.datos[i] === byte) && bytesAntes.length === file.datos.length,
  'Un fallo de cierre conserva el formulario y SQLite, informa el error y habilita reintentar');
  file.falloCierre = false;
  let liberar;
  file.esperar = new Promise(resolve => { liberar = resolve; });
  const escriturasAntes = file.escrituras;
  guardar.click();
  await esperar();
  check(dialogo.open && guardar.disabled && PSA.DB.ocupado && PSA.DB.getProyectos().length === 0,
    'Durante la escritura pendiente el botón queda deshabilitado y el modal sigue abierto');
  document.getElementById('proyecto-form').requestSubmit();
  dialogo.dispatchEvent(new Event('cancel', { cancelable: true }));
  check(dialogo.open && nombre.value === nombreProyecto, 'Los envíos repetidos y Escape no interrumpen la escritura');
  liberar();
  await esperar();
  file.esperar = null;
  const proyecto = PSA.DB.getProyectos()[0];
  check(!!proyecto && proyecto.nombre === nombreProyecto && !dialogo.open &&
    document.querySelectorAll('#tabla-proyectos-body tr').length === 1 &&
    document.querySelector('#tabla-proyectos-body strong').textContent === nombreProyecto,
  'Guardar persiste el nuevo proyecto, cierra el modal y actualiza el listado');
  check(PSA.DB.getProyectos().length === 1 && file.escrituras === escriturasAntes + 1,
    'Los envíos repetidos no duplican el proyecto ni la escritura');

  const SQL = await initSqlJs();
  const creada = new SQL.Database(file.datos);
  try {
    const filaCreada = creada.exec('SELECT id, nombre FROM proyectos')[0].values;
    check(filaCreada.length === 1 && filaCreada[0][0] === proyecto.id &&
      filaCreada[0][1] === nombreProyecto, 'El proyecto creado se conserva al reabrir el archivo SQLite');
  } finally {
    creada.close();
  }
  const tablero = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Tablero sintético' });

  const fila = document.querySelector('#tabla-proyectos-body tr');
  fila.querySelector('.row-actions button').click();
  check(dialogo.open && PSA.Proyectos.editandoId === proyecto.id &&
    document.getElementById('project-dialog-title').textContent === 'Editar proyecto' &&
    descripcion.value === 'Detalle conservado\nal reintentar' && tecnologias.value === 'SQLite\nJavaScript',
  'Editar reutiliza la ficha modal existente');
  const nombreEditado = 'Proyecto editado desde el modal';
  nombre.value = nombreEditado;
  file.fallo = true;
  guardar.click();
  await esperar();
  check(dialogo.open && nombre.value === nombreEditado && PSA.Proyectos.editandoId === proyecto.id &&
    PSA.DB.getProyectos()[0].nombre === nombreProyecto && !guardar.disabled && !error.hidden &&
    error.textContent.includes('No se guardó el proyecto:'),
  'Un fallo de edición conserva el borrador y permite reintentar sin alterar el registro');
  file.fallo = false;
  guardar.click();
  await esperar();
  check(!dialogo.open && PSA.DB.getProyectos()[0].nombre === nombreEditado &&
    PSA.DB.getProyectos().length === 1 && PSA.DB.getProyectos()[0].id === proyecto.id &&
    document.querySelector('#tabla-proyectos-body strong').textContent === nombreEditado,
  'Guardar edición actualiza el proyecto y el listado como antes');
  const reabierta = new SQL.Database(file.datos);
  try {
    const filaGuardada = reabierta.exec('SELECT id, nombre FROM proyectos')[0].values;
    const vinculo = reabierta.exec('SELECT proyecto_id FROM tableros WHERE id=?', [tablero])[0].values;
    check(filaGuardada.length === 1 && filaGuardada[0][0] === proyecto.id &&
      filaGuardada[0][1] === nombreEditado && vinculo[0][0] === proyecto.id,
    'La reapertura de los bytes SQLite conserva la edición y la relación con el tablero');
  } finally {
    reabierta.close();
  }
  document.querySelector('#tabla-proyectos-body .row-actions button:nth-child(2)').click();
  check(document.getElementById('v-tableros').classList.contains('active') &&
    document.getElementById('tableros-proyecto').value === proyecto.id,
  'La acción Tableros abre el proyecto asociado');
  return { resultados };
};

window.probarDetallesProyecto = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  PSA.cambiarTab('v-proyectos', 'v-proyectos');
  const $ = id => document.getElementById(id);
  const dialogo = $('proyecto-dialog');
  const descripcion = $('p-descripcion');
  const tecnologias = $('p-tecnologias-principales');
  const guardar = dialogo.querySelector('[data-action="project-save"]');
  const esperar = async () => {
    for (let i = 0; i < 200; i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      if (!PSA.DB.ocupado) return;
    }
    throw new Error('El guardado de proyecto no finalizó.');
  };
  const abrir = id => {
    const fila = Array.from(document.querySelectorAll('#tabla-proyectos-body tr'))
      .find(tr => tr.querySelector('strong').textContent === PSA.DB.getProyectos().find(p => p.id === id).nombre);
    fila.querySelector('.row-actions button').click();
  };
  const descLarga = 'Alcance <script>texto</script>\n' + 'x'.repeat(4000);
  const tech = 'Python, Django, PostgreSQL\nJavaScript, HTML5, CSS3\nSQLite, Electron';
  const casos = [
    [descLarga, tech], ['', ''], ['Solo descripción\ncon salto', ''], ['', 'Solo tecnología\nSQLite']
  ];
  const ids = [];
  for (const [indice, [desc, tec]] of casos.entries()) {
    document.querySelector('[data-action="project-new"]').click();
    check(descripcion.value === '' && tecnologias.value === '', 'Los campos opcionales comienzan vacíos ' + indice);
    $('p-nombre').value = 'Detalle sintético ' + indice;
    $('p-responsable').value = 'Responsable';
    $('p-inicio').value = '2026-12-06';
    descripcion.value = ' \n' + desc + ' \n';
    tecnologias.value = ' \n' + tec + ' \n';
    guardar.click();
    await esperar();
    const fila = PSA.DB.getProyectos().find(p => p.nombre === 'Detalle sintético ' + indice);
    check(!dialogo.open && !!fila && fila.descripcion === desc && fila.tecnologias_principales === tec,
      'Creación opcional y recorte exterior ' + indice);
    ids.push(fila.id);
  }
  check(!document.querySelector('#tabla-proyectos-body script') && !document.querySelector('#tabla-proyectos-body').textContent.includes(descLarga),
    'El listado conserva el diseño compacto sin insertar el contenido como HTML');
  const original = PSA.DB.getProyectos().find(p => p.id === ids[0]);
  const otros = p => Object.fromEntries(Object.entries(p).filter(([k]) =>
    !['descripcion', 'tecnologias_principales', 'updated_at'].includes(k)));
  const cambios = [
    ['Descripción editada\nsegunda línea', tech],
    ['Descripción editada\nsegunda línea', 'Nueva tecnología\nSQLite'],
    ['Ambos cambiados', 'Ambas tecnologías'],
    ['', '']
  ];
  for (const [desc, tec] of cambios) {
    abrir(ids[0]);
    const anterior = PSA.DB.getProyectos().find(p => p.id === ids[0]);
    check(descripcion.value === anterior.descripcion && tecnologias.value === anterior.tecnologias_principales,
      'Editar carga los dos valores existentes');
    descripcion.value = ' ' + desc + ' ';
    tecnologias.value = ' ' + tec + ' ';
    guardar.click();
    await esperar();
    const actual = PSA.DB.getProyectos().find(p => p.id === ids[0]);
    check(!dialogo.open && actual.descripcion === desc && actual.tecnologias_principales === tec &&
      JSON.stringify(otros(actual)) === JSON.stringify(otros(original)),
    'Edición conserva los demás campos y admite valores vacíos');
  }
  abrir(ids[2]);
  const temaAnterior = document.documentElement.dataset.theme;
  for (const tema of ['light', 'dark']) {
    PSA.Tema.aplicar(tema, false);
    const rect = dialogo.getBoundingClientRect();
    const campo = descripcion.getBoundingClientRect();
    check(campo.width > 0 && campo.left >= rect.left && campo.right <= rect.right &&
      getComputedStyle(descripcion).color !== getComputedStyle(descripcion).backgroundColor,
    'Campos multilínea adaptados al tema ' + tema);
  }
  PSA.Tema.aplicar(temaAnterior, false);
  dialogo.querySelector('[data-action="project-clear"]').click();

  const anteriorURL = URL.createObjectURL;
  const anteriorClick = HTMLAnchorElement.prototype.click;
  let csv;
  URL.createObjectURL = blob => { csv = blob; return 'blob:prueba-aislada'; };
  HTMLAnchorElement.prototype.click = function () {};
  try {
    PSA.Proyectos.exportarCSV();
    const contenido = await csv.text();
    check(contenido.includes('Descripción,Tecnologías principales') &&
      contenido.includes('Solo descripción\ncon salto') && contenido.includes('Solo tecnología\nSQLite'),
    'La exportación CSV incluye ambos campos y sus saltos de línea');
  } finally {
    URL.createObjectURL = anteriorURL;
    HTMLAnchorElement.prototype.click = anteriorClick;
  }
  const SQL = await initSqlJs();
  const reabierta = new SQL.Database(window.__archivoPruebaTableros.datos);
  try {
    const filas = reabierta.exec('SELECT descripcion,tecnologias_principales FROM proyectos WHERE id=?', [ids[2]])[0].values[0];
    check(filas[0] === casos[2][0] && filas[1] === '', 'Reabrir SQLite conserva el texto multilínea');
  } finally {
    reabierta.close();
  }
  return { resultados };
};

window.probarEstadoOperativoTableros = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const luminancia = color => color.match(/[\d.]+/g).slice(0, 3).map(valor => {
    const canal = Number(valor) / 255;
    return canal <= .04045 ? canal / 12.92 : ((canal + .055) / 1.055) ** 2.4;
  }).reduce((suma, canal, i) => suma + canal * [.2126, .7152, .0722][i], 0);
  const contraste = (texto, fondo) => {
    const a = luminancia(texto);
    const b = luminancia(fondo);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  };
  await prepararPruebaTableros();
  document.getElementById('p-nombre').value = 'Proyecto operativo sintético';
  document.getElementById('p-responsable').value = 'Responsable local';
  document.getElementById('p-inicio').value = '2026-12-01';
  await PSA.Proyectos.guardarProyecto();
  const proyecto = PSA.DB.getProyectos()[0];
  const id = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Tablero operativo <b>texto</b>' });
  PSA.Tableros.abrirProyecto(proyecto.id);
  document.querySelector(`[data-accion="abrir"][data-id="${id}"]`).click();
  const $ = selector => document.querySelector(selector);
  const actual = () => PSA.Trabajo.getTableros().find(t => t.id === id);
  const eventos = () => PSA.Trabajo.getActividad({ tableroId: id }).filter(e => e.tipo === 'tablero_estado_operativo_cambiado');
  const abrir = () => $('[data-accion="editar-tablero-actual"]').click();
  const campo = nombre => $('#trabajo-form').elements.namedItem(nombre);
  const colores = new Set([getComputedStyle($('.board-state-dot')).backgroundColor]);
  const estado = valor => {
    campo('estado_operativo').value = valor;
    campo('estado_operativo').dispatchEvent(new Event('change', { bubbles: true }));
  };
  const guardar = async () => {
    $('#trabajo-form').requestSubmit();
    for (let intento = 0; intento < 200; intento++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      if (!PSA.DB.ocupado) return;
    }
    throw new Error('La escritura del tablero no terminó.');
  };
  check($('.board-preview .board-state').textContent.trim() === 'En curso' &&
    $('#tablero-estado-operativo').textContent.trim() === 'En curso' &&
    $('#tablero-motivo-estado').hidden && !$('.board-preview .board-state-reason'),
  'Estado predeterminado visible en listado y encabezado, sin motivo vacío');
  check($('.board-state-dot').getAttribute('aria-hidden') === 'true',
    'Círculo decorativo acompañado de texto accesible');
  abrir();
  check(campo('estado_operativo').value === 'en_curso' &&
    getComputedStyle(campo('motivo_estado').closest('label')).display === 'none',
  'Editor existente carga el estado actual y oculta el motivo En curso');
  estado('en_pausa');
  check(campo('motivo_estado').required && !campo('motivo_estado').closest('label').hidden,
    'Pausar muestra el motivo obligatorio');
  await guardar();
  check($('#trabajo-dialog').open && actual().estado_operativo === 'en_curso' && eventos().length === 0,
    'Motivo vacío no confirma cambios ni cierra el editor');
  campo('motivo_estado').value = ' \t\n ';
  await guardar();
  check($('#trabajo-dialog-error').textContent.includes('motivo') && $('#trabajo-dialog').open &&
    campo('motivo_estado').value === ' \t\n ', 'Espacios solos muestran error y conservan la ficha');
  const motivo = 'Pendiente de autorización <img src=x onerror=alert(1)>\n' + 'MotivoExtenso'.repeat(35);
  campo('motivo_estado').value = motivo;
  estado('detenido');
  estado('en_curso');
  estado('en_pausa');
  check(campo('motivo_estado').value === motivo, 'Cambiar estados conserva el borrador del motivo');
  await guardar();
  check(!$('#trabajo-dialog').open && actual().estado_operativo === 'en_pausa' && actual().motivo_estado === motivo,
    'Pausar confirma estado y motivo y cierra después de persistir');
  colores.add(getComputedStyle($('.board-state-dot')).backgroundColor);
  check($('.board-preview .board-state-reason').textContent.includes(motivo) &&
    $('#tablero-motivo-estado').textContent === 'Motivo: ' + motivo &&
    !$('.board-preview img') && !$('#tablero-motivo-estado img'),
  'Listado y encabezado muestran el motivo completo, multilínea y escapado');
  const temaAnterior = document.documentElement.dataset.theme;
  for (const tema of ['light', 'dark']) {
    PSA.Tema.aplicar(tema, false);
    const motivoDOM = $('.board-preview .board-state-reason');
    const rect = motivoDOM.getBoundingClientRect();
    check(getComputedStyle(motivoDOM).whiteSpace === 'pre-wrap' &&
      motivoDOM.scrollWidth <= motivoDOM.clientWidth + 1 && rect.right <= innerWidth &&
      getComputedStyle($('.board-state-dot')).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
      contraste(getComputedStyle(motivoDOM).color, getComputedStyle($('.board-preview')).backgroundColor) >= 4.5 &&
      contraste(getComputedStyle($('.board-state')).color, getComputedStyle($('.board-preview')).backgroundColor) >= 4.5,
    'Motivo extenso y círculo legibles sin desbordamiento en tema ' + tema);
  }
  PSA.Tema.aplicar(temaAnterior, false);
  abrir();
  const cantidad = PSA.Trabajo.getActividad().length;
  await guardar();
  check(PSA.Trabajo.getActividad().length === cantidad, 'Guardar sin cambios no registra actividad');
  abrir();
  campo('motivo_estado').value = 'Motivo actualizado';
  await guardar();
  const cambio = JSON.parse(eventos()[0].detalle);
  check(cambio.anterior.motivo_estado === motivo && cambio.actual.motivo_estado === 'Motivo actualizado',
    'Cambiar solo el motivo conserva anterior y nuevo en el historial');
  abrir();
  estado('detenido');
  campo('motivo_estado').value = 'Recursos no disponibles';
  for (const fallo of ['fallo', 'falloCierre']) {
    const cantidadAntes = eventos().length;
    window.__archivoPruebaTableros[fallo] = true;
    await guardar();
    check($('#trabajo-dialog').open && campo('motivo_estado').value === 'Recursos no disponibles' &&
      campo('estado_operativo').value === 'detenido' && actual().estado_operativo === 'en_pausa' &&
      eventos().length === cantidadAntes && $('#trabajo-dialog-error').textContent.includes('No se guardó'),
    'Error de ' + fallo + ' conserva formulario, estado y actividad confirmados');
    window.__archivoPruebaTableros[fallo] = false;
  }
  await guardar();
  check(actual().estado_operativo === 'detenido' && !$('#trabajo-dialog').open &&
    $('.board-preview .board-state').textContent.trim() === 'Detenido',
  'Reintento permite confirmar Detenido');
  colores.add(getComputedStyle($('.board-state-dot')).backgroundColor);
  check(colores.size === 3, 'Los tres estados tienen círculos de colores diferentes');
  const listas = PSA.Trabajo.getListas(id);
  const tarjetaId = await PSA.Trabajo.guardarTarjeta({ lista_id: listas[0].id, titulo: 'Editable detenida' });
  await PSA.Trabajo.moverTarjeta(tarjetaId, listas[1].id, 0);
  PSA.renderTodo();
  check(!$('[data-accion="editar-tablero-actual"]').disabled &&
    !$(`[data-accion="nueva-tarjeta"][data-id="${listas[0].id}"]`).disabled &&
    PSA.Trabajo.getTarjetas().find(t => t.id === tarjetaId).lista_id === listas[1].id,
  'Detenido no bloquea la edición, creación ni movimiento de tarjetas');
  await PSA.Trabajo.archivar('tablero', id, true);
  await PSA.Trabajo.archivar('tablero', id, false);
  check(actual().estado_operativo === 'detenido', 'Archivado y restauración conservan el estado operativo');
  PSA.renderTodo();
  PSA.Actividad.mostrarTablero(id);
  const item = Array.from(document.querySelectorAll('.activity-item')).find(nodo => nodo.textContent.includes('Estado operativo:'));
  check(item && item.querySelector('strong').textContent.includes('Tablero: Tablero operativo') &&
    !item.textContent.includes('Tarjeta eliminada') && !item.querySelector('.activity-open-card'),
  'Actividad identifica el tablero y no inventa una tarjeta para el evento');
  const evento = eventos()[0];
  PSA.Dashboard.render();
  check($('#dash-actividad-reciente strong').textContent.startsWith('Tablero: '),
    'Actividad reciente del panel también identifica el evento como tablero');
  check(PSA.Actividad.resumir(evento).includes('En pausa → Detenido') &&
    PSA.Actividad.resumir(evento).includes('Motivo anterior: Motivo actualizado') &&
    item.querySelector('time').textContent === PSA.formatFechaHora(evento.created_at),
  'Resumen conserva motivos y utiliza el formato horario compartido de Buenos Aires');
  PSA.ReporteTablero.abrir(id);
  $('#reporte-vista-previa').click();
  check($('#reporte-documento').textContent.includes('Estado operativo actual al momento de generar el reporte:') &&
    $('#reporte-documento').textContent.includes('Detenido') &&
    $('#reporte-documento').textContent.includes('Motivo actual: Recursos no disponibles'),
  'Reporte muestra estado y motivo actuales, diferenciados del período');
  for (const tema of ['light', 'dark']) {
    PSA.Tema.aplicar(tema, false);
    check(Array.from(document.querySelectorAll('#reporte-documento .report-state')).every(nodo =>
      contraste(getComputedStyle(nodo).color, getComputedStyle($('#reporte-documento')).backgroundColor) >= 4.5),
    'Estado y motivo del reporte mantienen contraste mínimo 4,5:1 en tema ' + tema);
  }
  PSA.Tema.aplicar(temaAnterior, false);
  let impresiones = 0;
  const printOriginal = window.print;
  window.print = () => { impresiones++; };
  try {
    $('#reporte-pdf').click();
    check(impresiones === 1 && $('#reporte-documento-impresion').textContent.includes('Recursos no disponibles'),
      'Documento de impresión conserva el estado y motivo del reporte');
  } finally {
    window.print = printOriginal;
    window.dispatchEvent(new Event('afterprint'));
  }
  $('#reporte-cerrar').click();
  PSA.Tableros.abrirProyecto(proyecto.id);
  document.querySelector(`[data-accion="abrir"][data-id="${id}"]`).click();
  abrir();
  estado('en_curso');
  await guardar();
  check(actual().motivo_estado === '' && $('#tablero-motivo-estado').hidden &&
    !$('.board-preview .board-state-reason') && JSON.parse(eventos()[0].detalle).anterior.motivo_estado === 'Recursos no disponibles',
  'Reanudar limpia el motivo visible y preserva el anterior en el historial');
  return { resultados, tableroId: id };
};

window.probarPresentacionTableros = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  document.getElementById('p-nombre').value = 'Proyecto sintético';
  document.getElementById('p-responsable').value = 'Responsable';
  document.getElementById('p-inicio').value = '2026-01-01';
  await PSA.Proyectos.guardarProyecto();
  const proyecto = PSA.DB.getProyectos()[0];
  const a = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Primer tablero', descripcion: 'Descripción <b>primera</b>\ncompleta' });
  const b = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Segundo tablero', descripcion: 'Descripción segunda' });
  const listas = PSA.Trabajo.getListas(a);
  await PSA.Trabajo.guardarTarjeta({ lista_id: listas[0].id, titulo: 'Tarjeta', descripcion: 'Descripción privada de tarjeta',
    inicio: '2026-01-01', vencimiento: '2026-12-01' });
  PSA.cambiarTab('v-tableros', 'v-tableros');
  PSA.Tableros.render();
  const accion = (nombre, id) => document.querySelector(`[data-accion="${nombre}"][data-id="${CSS.escape(id)}"]`);
  const ficha = document.getElementById('tablero-ficha');
  accion('info-tablero', a).click();
  check(!ficha.hidden && ficha.textContent.includes('Descripción <b>primera</b>\ncompleta') &&
    !ficha.querySelector('b') && !document.getElementById('trabajo-dialog').open, 'Ficha muestra texto completo escapado sin editor');
  accion('info-tablero', b).click();
  check(ficha.textContent.includes('Descripción segunda') && accion('info-tablero', a).getAttribute('aria-expanded') === 'false',
    'Ficha cambia de tablero');
  const rect = ficha.getBoundingClientRect();
  check(rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
    'Ficha dentro del viewport');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(ficha.hidden && document.activeElement === accion('info-tablero', b), 'Escape cierra y devuelve el foco');
  accion('info-tablero', a).click();
  document.body.click();
  check(ficha.hidden, 'Clic exterior cierra la ficha');
  const encabezado = document.querySelector('.board-preview-heading');
  const titulo = encabezado.querySelector('h3').getBoundingClientRect();
  const botones = Array.from(encabezado.querySelectorAll('.board-preview-actions button'));
  check(botones.length === 3 && botones.every(boton => {
    const r = boton.getBoundingClientRect();
    return r.left >= titulo.right && r.top < titulo.bottom && r.bottom > titulo.top && r.right <= innerWidth;
  }), 'Nombre y acciones comparten línea sin desbordar');
  accion('abrir', a).click();
  check(!document.getElementById('tablero-detalle').textContent.includes('Descripción <b>primera') &&
    !document.querySelector('.work-card').textContent.includes('Descripción privada de tarjeta') &&
    document.querySelector('.work-card').textContent.includes('Tarjeta') &&
    !document.querySelector('.work-card-labels'), 'Detalle oculta descripciones y tarjetas sin etiquetas no dejan contenedores vacíos');
  const cambiar = async (id, color, predeterminado = false) => {
    accion('color-lista', id).click();
    const form = document.getElementById('trabajo-form');
    const input = form.elements.namedItem('color');
    input.value = color;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    form.elements.namedItem('predeterminado').checked = predeterminado;
    form.requestSubmit();
    for (let i = 0; i < 1000 && document.getElementById('trabajo-dialog').open; i++) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    if (document.getElementById('trabajo-dialog').open) throw new Error('No se guardó el color de etapa.');
  };
  for (const [indice, color, texto] of [[0, '#ffffff', 'rgb(0, 0, 0)'], [1, '#000000', 'rgb(255, 255, 255)'], [2, '#777777', 'rgb(0, 0, 0)']]) {
    await cambiar(listas[indice].id, color);
    for (const tema of ['light', 'dark']) {
      document.documentElement.dataset.theme = tema;
      const lista = document.querySelector(`.kanban-list[data-list-id="${CSS.escape(listas[indice].id)}"]`);
      const cabecera = lista.querySelector('.kanban-list-header');
      const colorTexto = getComputedStyle(cabecera.querySelector('h3')).color;
      check(getComputedStyle(cabecera).backgroundColor === `rgb(${parseInt(color.slice(1, 3), 16)}, ${parseInt(color.slice(3, 5), 16)}, ${parseInt(color.slice(5, 7), 16)})` &&
        colorTexto === texto && getComputedStyle(cabecera.querySelector('.work-meta')).color === texto &&
        getComputedStyle(cabecera.querySelector('summary')).color === texto &&
        getComputedStyle(lista.querySelector('.work-card') || lista.querySelector('.work-cards')).backgroundColor !== getComputedStyle(cabecera).backgroundColor,
      'Color ' + color + ' y contraste en tema ' + tema);
    }
  }
  await cambiar(listas[0].id, '#ffffff', true);
  check(PSA.Trabajo.getListas(a)[0].color === '' && PSA.Trabajo.getListas(a)[1].color === '#000000',
    'Restablecimiento independiente');
  accion('abrir', b).click();
  accion('abrir', a).click();
  check(PSA.Trabajo.getListas(a)[1].color === '#000000' &&
    document.querySelector(`.kanban-list[data-list-id="${CSS.escape(listas[1].id)}"] .work-list-custom`),
  'Color conservado al cambiar de tablero');
  return { resultados, archivo: Array.from(window.__archivoPruebaTableros.datos), tablero: a, lista: listas[1].id };
};

window.probarEtiquetasVisiblesTarjetas = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  document.getElementById('p-nombre').value = 'Proyecto etiquetas visibles';
  document.getElementById('p-responsable').value = 'Responsable';
  document.getElementById('p-inicio').value = '2026-01-01';
  await PSA.Proyectos.guardarProyecto();
  const proyecto = PSA.DB.getProyectos()[0];
  const tablero = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Tablero de etiquetas' });
  const lista = PSA.Trabajo.getListas(tablero)[0];
  const etiquetaUno = await PSA.Trabajo.guardarEtiqueta({ nombre: 'Operaciones', color: '#336699' });
  const nombreEscapado = 'Control & <script>sin ejecutar</script>';
  const etiquetaDos = await PSA.Trabajo.guardarEtiqueta({ nombre: nombreEscapado, color: '#aa3311' });
  const nombreLargo = 'Etiqueta de nombre extenso '.repeat(2).trim();
  const etiquetaLarga = await PSA.Trabajo.guardarEtiqueta({ nombre: nombreLargo, color: '#777777' });
  const sinEtiquetas = await PSA.Trabajo.guardarTarjeta({
    lista_id: lista.id, titulo: 'Sin etiquetas', descripcion: 'Descripción sin cambios'
  });
  const unaEtiqueta = await PSA.Trabajo.guardarTarjeta({
    lista_id: lista.id, titulo: 'Una etiqueta', etiquetas: [etiquetaUno]
  });
  const variasEtiquetas = await PSA.Trabajo.guardarTarjeta({
    lista_id: lista.id, titulo: 'Varias etiquetas', etiquetas: [etiquetaUno, etiquetaDos, etiquetaLarga]
  });
  PSA.cambiarTab('v-tableros', 'v-tableros');
  PSA.Tableros.render();
  document.querySelector(`[data-accion="abrir"][data-id="${CSS.escape(tablero)}"]`).click();

  const tarjeta = id => document.querySelector(`.work-card[data-card-id="${CSS.escape(id)}"]`);
  const contenedor = id => tarjeta(id).querySelector('.work-card-labels');
  check(!contenedor(sinEtiquetas) && tarjeta(sinEtiquetas).textContent.includes('Sin etiquetas'),
    'Sin etiquetas: no se genera contenedor vacío ni se altera la tarjeta');
  check(contenedor(unaEtiqueta)?.children.length === 1 &&
    contenedor(unaEtiqueta).textContent.includes('Operaciones') &&
    tarjeta(unaEtiqueta).querySelector('h4').nextElementSibling === contenedor(unaEtiqueta),
  'Una etiqueta: visible inmediatamente debajo del título');
  check(contenedor(variasEtiquetas)?.children.length === 3 &&
    contenedor(variasEtiquetas).textContent.includes(nombreEscapado) &&
    contenedor(variasEtiquetas).textContent.includes(nombreLargo) &&
    !contenedor(variasEtiquetas).querySelector('script') &&
    !contenedor(variasEtiquetas).closest('.work-card-more'),
  'Varias etiquetas: nombres completos escapados fuera de Más información');
  check(contenedor(variasEtiquetas).querySelector('.work-color-336699-light') &&
    contenedor(variasEtiquetas).querySelector('.work-color-aa3311-light') &&
    contenedor(variasEtiquetas).querySelector('.work-color-777777-dark'),
  'Cada etiqueta conserva su color configurado');

  const luminancia = color => {
    const canales = color.match(/\d+/g).slice(0, 3).map(canal => {
      const normalizado = Number(canal) / 255;
      return normalizado <= 0.04045 ? normalizado / 12.92 : ((normalizado + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2];
  };
  const contraste = (fondo, texto) => {
    const valores = [luminancia(fondo), luminancia(texto)].sort((a, b) => b - a);
    return (valores[0] + 0.05) / (valores[1] + 0.05);
  };
  let coloresClaro;
  for (const tema of ['light', 'dark']) {
    document.documentElement.dataset.theme = tema;
    const grupo = contenedor(variasEtiquetas);
    const colores = Array.from(grupo.querySelectorAll('.work-badge')).map(elemento => ({
      fondo: getComputedStyle(elemento).backgroundColor,
      texto: getComputedStyle(elemento).color
    }));
    check(getComputedStyle(grupo).display !== 'none' &&
      grupo.children.length === 3 &&
      colores.every(color => contraste(color.fondo, color.texto) >= 4.5),
    'Etiquetas visibles con contraste WCAG AA en tema ' + tema);
    if (tema === 'light') coloresClaro = colores;
    else check(JSON.stringify(colores) === JSON.stringify(coloresClaro),
      'Colores y contraste de etiquetas se conservan al cambiar de tema');
    check(Array.from(grupo.querySelectorAll('.work-badge')).every(elemento =>
      elemento.scrollWidth <= elemento.clientWidth),
    'Nombres de etiquetas largos no desbordan en tema ' + tema);
  }
  check(PSA.Trabajo.getTarjetaEtiquetas(variasEtiquetas).length === 3 &&
    tarjeta(variasEtiquetas).querySelector('.work-card-menu [data-accion="tarjeta"]'),
  'Relaciones persistidas y acciones de tarjeta permanecen disponibles');
  return { resultados, etiquetas: [etiquetaUno, etiquetaDos, etiquetaLarga] };
};

window.probarPersistenciaA3 = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  const file = window.__archivoPruebaTableros;
  const selector = window.showDirectoryPicker;
  const set = (id, valor) => { document.getElementById(id).value = valor; };
  set('p-nombre', 'Proyecto sintético A3');
  set('p-responsable', 'Responsable de prueba');
  set('p-inicio', '2026-11-07');
  await PSA.Proyectos.guardarProyecto();
  const proyecto = PSA.DB.getProyectos()[0];
  check(!!proyecto, 'A3 browser: creación confirmada en archivo virtual');
  const original = file.datos.slice();
  const mismasBytes = () => file.datos.length === original.length &&
    file.datos.every((valor, indice) => valor === original[indice]);
  PSA.Proyectos.editarProyecto(proyecto.id);
  set('p-nombre', 'Cambio pendiente A3');
  const fallos = [
    ['errorWritable', new DOMException('Bloqueo simulado', 'NoModificationAllowedError')],
    ['errorWritable', new Error('Fallo createWritable sintético')],
    ['fallo', true], ['falloCierre', true],
    ['errorEscritura', new DOMException('Abortado simulado', 'AbortError')],
    ['errorLectura', new DOMException('Archivo eliminado simulado', 'NotFoundError')]
  ];
  for (const [campo, error] of fallos) {
    file[campo] = error;
    await PSA.Proyectos.guardarProyecto();
    check(PSA.DB.getProyectos()[0].nombre === proyecto.nombre && mismasBytes(),
      'A3 browser: ' + campo + ' conserva SQLite confirmado');
    check(document.getElementById('p-nombre').value === 'Cambio pendiente A3' &&
      PSA.Proyectos.editandoId === proyecto.id, 'A3 browser: ' + campo + ' conserva formulario');
    check(document.getElementById('toast').textContent.startsWith('No se guardó el proyecto:') &&
      !PSA.DB.ocupado, 'A3 browser: ' + campo + ' informa fallo sin éxito');
    file[campo] = null;
  }
  check(file.abortos === 3, 'A3 browser: write, close y aborto intentan abortar el stream');
  file.permiso = 'prompt';
  await PSA.Proyectos.guardarProyecto();
  check(PSA.DB.esperaPermiso && document.getElementById('btn-db-connect').textContent === 'Reconectar vertex.db',
    'A3 browser: permiso revocado ofrece reconexión');
  await PSA.gestionarConexionDB();
  check(PSA.DB.esperaPermiso && mismasBytes(), 'A3 browser: autorización denegada conserva datos');
  file.permiso = 'granted';
  const confirmar = window.confirm;
  window.confirm = () => { throw new Error('Reautorizar no debe pedir descartar el formulario'); };
  try {
    await PSA.gestionarConexionDB();
  } finally {
    window.confirm = confirmar;
  }
  check(!PSA.DB.esperaPermiso && PSA.Proyectos.editandoId === proyecto.id &&
    document.getElementById('p-nombre').value === 'Cambio pendiente A3',
  'A3 browser: reconexión no recarga SQLite ni descarta formulario');
  await PSA.Proyectos.guardarProyecto();
  check(PSA.DB.getProyectos()[0].nombre === 'Cambio pendiente A3' &&
    PSA.Proyectos.editandoId === null && document.getElementById('toast').textContent.includes('actualizado correctamente'),
  'A3 browser: reintento confirma edición y limpia formulario solo tras close');
  check(document.getElementById('tabla-proyectos-body').textContent.includes('Cambio pendiente A3') &&
    document.getElementById('dash-estado').textContent.includes('Proyectos totales'),
  'A3 browser: tabla y dashboard reflejan el guardado confirmado');
  const previo = file.datos.slice();
  const vacio = { ...file, datos: new Uint8Array(), escrituras: 0 };
  window.showDirectoryPicker = async () => ({
    kind: 'directory', name: 'Vacía sintética', async getFileHandle() { return vacio; }
  });
  try {
    await PSA.gestionarConexionDB(true);
    check(vacio.escrituras === 0 && PSA.DB.getProyectos()[0].nombre === 'Cambio pendiente A3',
      'A3 browser: archivo existente vacío no sustituye conexión activa');
  } finally {
    window.showDirectoryPicker = selector;
  }
  check(file.datos.every((valor, indice) => valor === previo[indice]),
    'A3 browser: cambio fallido no modifica el archivo virtual anterior');
  return { resultados, archivo: Array.from(file.datos), proyectoId: proyecto.id };
};

window.probarBackupsB1B2 = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  document.getElementById('p-nombre').value = 'Proyecto de respaldo sintético';
  document.getElementById('p-responsable').value = 'Responsable de prueba';
  document.getElementById('p-inicio').value = '2026-11-07';
  await PSA.Proyectos.guardarProyecto();
  const proyecto = PSA.DB.getProyectos()[0];
  PSA.Proyectos.editarProyecto(proyecto.id);
  document.getElementById('p-nombre').value = 'Edición pendiente no incluida';
  const file = window.__archivoPruebaTableros;
  const bytes = file.datos.slice();
  const ubicacion = PSA.DB.estado.ubicacion;
  const originalSelector = window.showSaveFilePicker;
  const estados = [];
  const registrar = event => estados.push(event.detail.estado);
  window.addEventListener('psa:backup-state', registrar);
  const destino = { ...file, name: 'VERTEX_backup_browser_sintetico.db', datos: new Uint8Array(), escrituras: 0,
    async isSameEntry(otro) { return this === otro; } };
  window.showSaveFilePicker = async () => destino;
  const intacta = () => file.datos.length === bytes.length && file.datos.every((valor, indice) => valor === bytes[indice]);
  try {
    const resultado = await PSA.DB.crearBackup();
    check(resultado.ok && resultado.versionEsquema === PSA.Esquema.VERSION && resultado.tamano === bytes.length,
      'B1 browser: respaldo escrito, cerrado y validado');
    check(destino.datos.length === bytes.length && destino.datos.every((valor, indice) => valor === bytes[indice]),
      'B1 browser: bytes corresponden al estado confirmado');
    check(intacta() && PSA.DB.estado.ubicacion === ubicacion && PSA.DB.getProyectos()[0].id === proyecto.id,
      'B1 browser: datos y conexión activa permanecen intactos');
    check(PSA.Proyectos.editandoId === proyecto.id && document.getElementById('p-nombre').value === 'Edición pendiente no incluida',
      'B1 browser: respaldo no descarta ni incluye el formulario pendiente');
    check(estados[0] === 'en_curso' && estados.at(-1) === 'exitosa',
      'B1 browser: estados de inicio y finalización confirmada');
    const validacion = await PSA.DB.validarBackup(destino);
    check(validacion.valido && validacion.consultas.proyectos === 1 && destino.escrituras === 1,
      'B2 browser: validación independiente no escribe el origen');
    for (const [datos, codigo] of [[new Uint8Array(), 'archivo_vacio'], [new Uint8Array([1, 2, 3]), 'archivo_invalido'],
      [bytes.slice(0, 80), 'archivo_incompleto']]) {
      const invalida = { ...destino, datos, escrituras: 0 };
      const informe = await PSA.DB.validarBackup(invalida);
      check(!informe.valido && informe.codigo === codigo && invalida.escrituras === 0,
        'B2 browser: rechaza ' + codigo + ' sin modificar el archivo');
    }
    window.showSaveFilePicker = async () => file;
    let fallo;
    try { await PSA.DB.crearBackup(); } catch (error) { fallo = error; }
    check(!!fallo && intacta(), 'B1 browser: nunca respalda sobre el archivo activo');
    const fallida = { ...destino, datos: new Uint8Array(), falloCierre: true, escrituras: 0 };
    window.showSaveFilePicker = async () => fallida;
    fallo = null;
    try { await PSA.DB.crearBackup(); } catch (error) { fallo = error; }
    check(!!fallo && estados.at(-1) === 'fallida' && fallida.escrituras === 0 && intacta(),
      'B1 browser: fallo de cierre no confirma éxito');
    window.showSaveFilePicker = async () => { throw new DOMException('Cancelación sintética', 'AbortError'); };
    check((await PSA.DB.crearBackup()).cancelado && estados.at(-1) === 'cancelada' && intacta(),
      'B1 browser: cancelar no escribe ni cambia la conexión');
    window.showSaveFilePicker = async () => ({ ...destino, datos: new Uint8Array(), escrituras: 0 });
    check((await PSA.DB.crearBackup()).ok && !PSA.DB.ocupado,
      'B1 browser: recuperación después de error permite otro respaldo');
    check(PSA.Proyectos.editandoId === proyecto.id && document.querySelectorAll('[style]').length === 0,
      'B1/B2 browser: formulario y seguridad visual conservados');
  } finally {
    window.showSaveFilePicker = originalSelector;
    window.removeEventListener('psa:backup-state', registrar);
  }
  return { resultados, archivo: Array.from(destino.datos), proyectoId: proyecto.id };
};

window.probarSeguimientoTarjeta = async function () {
  const resultados = [];
  const check = (valor, nombre) => { if (!valor) throw new Error(nombre); resultados.push(nombre); };
  const $ = id => document.getElementById(id);
  const campo = nombre => $('seguimiento-form').elements.namedItem(nombre);
  const esperar = async () => {
    for (let indice = 0; indice < 1000 && PSA.DB.ocupado; indice++) await Promise.resolve();
    for (let indice = 0; indice < 5; indice++) await Promise.resolve();
  };
  await prepararPruebaTableros();
  await PSA.DB.saveProyecto({ id: 'seguimiento-ui', nombre: 'Proyecto de seguimiento', responsable: 'Prueba',
    division: '', inicio: '2026-11-12', meta: '', fin: '', estado: 'En curso', avance: 0,
    implementacion: 'No iniciado', cumplimiento: 'En curso (pendiente de evaluar)', objetivo: '', resultado: '', observaciones: '' }, true);
  const tablero = await PSA.Trabajo.guardarTablero({ proyecto_id: 'seguimiento-ui', nombre: 'Seguimiento UI' });
  const lista = PSA.Trabajo.getListas(tablero)[0].id;
  const tarjeta = await PSA.Trabajo.guardarTarjeta({ lista_id: lista, titulo: 'Tarjeta de prueba <segura>' });
  const otra = await PSA.Trabajo.guardarTarjeta({ lista_id: lista, titulo: 'Otra tarjeta' });
  PSA.Tableros.abrirProyecto('seguimiento-ui');
  document.querySelector(`[data-accion="abrir"][data-id="${tablero}"]`).click();
  const abrir = id => document.querySelector(`[data-accion="historial-tarjeta"][data-id="${id}"]`).click();
  const indicador = () => document.querySelector(`[data-card-id="${tarjeta}"] .work-follow-up`);
  abrir(tarjeta);
  check($('seguimiento-dialog').open && $('v-tableros').classList.contains('active') &&
    $('seguimiento-tarjeta').textContent === 'Tarjeta de prueba <segura>', 'Seguimiento: historial abre modal sin abandonar Kanban y escapa el título');
  check(!$('seguimiento-panel-historial').hidden && $('seguimiento-panel-registros').hidden,
    'Seguimiento: Ver historial abre la pestaña de actividad existente');
  $('seguimiento-tab-registros').click();
  check(!$('seguimiento-panel-registros').hidden && $('seguimiento-panel-historial').hidden,
    'Seguimiento: pestañas sincronizan paneles y selección');
  $('seguimiento-tab-registros').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  check($('seguimiento-tab-historial').getAttribute('aria-selected') === 'true', 'Seguimiento: flechas permiten navegar entre pestañas');
  $('seguimiento-tab-registros').click();
  $('seguimiento-nuevo').click();
  const hoy = new Date();
  check(campo('fecha').value === `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`,
    'Seguimiento: fecha inicial local del sistema');
  check(!$('seguimiento-form').checkValidity(), 'Seguimiento: tipo y descripción son obligatorios');
  campo('tipo').value = 'Solicitud'; campo('descripcion').value = '   ';
  $('seguimiento-form').requestSubmit(); await esperar();
  check($('seguimiento-error').textContent.includes('obligatorio') && !$('seguimiento-form').hidden &&
    PSA.Trabajo.getSeguimiento(tarjeta).length === 0, 'Seguimiento: valida descripción vacía sin perder formulario ni guardar');
  const tipos = ['Solicitud', 'Tarea pendiente', 'Realizado', 'Novedad'];
  const estados = ['Pendiente', 'En curso', 'Realizado', 'Cancelado'];
  const ids = [];
  for (let indice = 0; indice < tipos.length; indice++) {
    if (indice) $('seguimiento-nuevo').click();
    campo('fecha').value = '2026-11-' + (12 + indice);
    campo('tipo').value = tipos[indice]; campo('estado').value = estados[indice];
    campo('descripcion').value = 'Registro ' + indice + '\nDetalle <script>no ejecutar</script>';
    campo('vencimiento').value = indice === 0 ? '2026-12-01' : '';
    $('seguimiento-form').requestSubmit();
    $('seguimiento-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await esperar();
    const registros = PSA.Trabajo.getSeguimiento(tarjeta);
    ids.push(registros.find(fila => fila.tipo === tipos[indice]).id);
    check(registros.length === indice + 1, 'Seguimiento: crea ' + tipos[indice] + ' una sola vez pese a doble envío');
    check(Number(indicador()?.textContent.trim().split(' ')[0]) === Math.min(indice + 1, 2),
      'Seguimiento: indicador cuenta solo Pendiente y En curso al crear ' + tipos[indice]);
  }
  check(!$('seguimiento-lista').querySelector('script') && $('seguimiento-lista').textContent.includes('<script>'),
    'Seguimiento: descripciones multilínea escapadas');
  document.querySelector(`[data-seguimiento-editar="${ids[0]}"]`).click();
  campo('fecha').value = '2026-12-12'; campo('estado').value = 'Realizado';
  campo('vencimiento').value = '2026-12-20'; campo('descripcion').value = 'Descripción modificada\n' + 'Texto extenso '.repeat(1000);
  window.__archivoPruebaTableros.falloCierre = true;
  $('seguimiento-form').requestSubmit(); await esperar();
  check(!$('seguimiento-form').hidden && campo('descripcion').value.startsWith('Descripción modificada') &&
    PSA.Trabajo.getSeguimiento(tarjeta).find(fila => fila.id === ids[0]).estado === 'Pendiente',
    'Seguimiento: fallo de escritura conserva formulario y estado confirmado');
  window.__archivoPruebaTableros.falloCierre = false;
  $('seguimiento-form').requestSubmit(); await esperar();
  check(PSA.Trabajo.getSeguimiento(tarjeta).length === 4 && indicador().textContent.includes('1 pendientes'),
    'Seguimiento: editar estado y fecha actualiza registro existente e indicador');
  check($('seguimiento-lista').firstElementChild.dataset.seguimientoId === ids[0],
    'Seguimiento: orden cronológico por fecha descendente');
  document.querySelector(`[data-seguimiento-editar="${ids[0]}"]`).click();
  campo('vencimiento').value = '';
  $('seguimiento-form').requestSubmit(); await esperar();
  check(PSA.Trabajo.getSeguimiento(tarjeta).find(fila => fila.id === ids[0]).vencimiento === '',
    'Seguimiento: permite quitar vencimiento');
  document.querySelector(`[data-seguimiento-eliminar="${ids[1]}"]`).click();
  check(!$('seguimiento-confirmacion').hidden && PSA.Trabajo.getSeguimiento(tarjeta).length === 4,
    'Seguimiento: eliminar solicita confirmación dentro del modal');
  $('seguimiento-no-confirmar').click();
  check(PSA.Trabajo.getSeguimiento(tarjeta).length === 4, 'Seguimiento: cancelar eliminación no cambia datos');
  document.querySelector(`[data-seguimiento-eliminar="${ids[1]}"]`).click();
  $('seguimiento-confirmar').click(); await esperar();
  check(PSA.Trabajo.getSeguimiento(tarjeta).length === 3 && !indicador(),
    'Seguimiento: eliminar afecta solo al registro y oculta indicador en cero');
  $('seguimiento-tab-historial').click();
  check($('seguimiento-historial').textContent.includes('Anterior: Pendiente') &&
    $('seguimiento-historial').textContent.includes('Nuevo: Realizado') &&
    $('seguimiento-historial').textContent.includes('Se eliminó un registro'),
  'Seguimiento: historial muestra valores anterior/nuevo y eliminación conservada');
  check(PSA.Trabajo.getActividad({ tarjetaId: tarjeta }).filter(evento => evento.tipo === 'seguimiento_creado').length === 4 &&
    PSA.Trabajo.getActividad({ tarjetaId: tarjeta }).filter(evento => evento.tipo === 'seguimiento_modificado').length === 2,
  'Seguimiento: no duplica eventos al crear o cambiar estado');
  $('seguimiento-cerrar').click();
  check(!$('seguimiento-dialog').open, 'Seguimiento: cierre del modal');
  abrir(otra); $('seguimiento-tab-registros').click();
  check($('seguimiento-lista').textContent.includes('No hay registros'), 'Seguimiento: aísla los registros de otras tarjetas');
  $('seguimiento-cerrar').click();
  for (let indice = 0; indice < 52; indice++) {
    await PSA.Trabajo.guardarSeguimiento({ tarjeta_id: tarjeta, fecha: '2026-12-15', tipo: 'Novedad',
      estado: 'Pendiente', descripcion: 'Registro paginado ' + indice });
  }
  PSA.renderTodo(); indicador().click();
  check(!$('seguimiento-panel-registros').hidden && $('seguimiento-lista').children.length === 50 && !$('seguimiento-mas').hidden,
    'Seguimiento: indicador abre directamente Seguimiento y pagina muchos registros');
  $('seguimiento-mas').click();
  check($('seguimiento-lista').children.length === 55 && $('seguimiento-mas').hidden,
    'Seguimiento: carga la página siguiente sin perder registros');
  $('seguimiento-nuevo').click(); campo('descripcion').value = 'Cambio no guardado';
  $('seguimiento-cerrar').click();
  check($('seguimiento-dialog').open && !$('seguimiento-confirmacion').hidden,
    'Seguimiento: cerrar con cambios pide descarte mediante confirmación visual');
  $('seguimiento-confirmar').click();
  await PSA.Trabajo.archivar('tarjeta', tarjeta, true);
  document.getElementById('tablero-ver-archivados').checked = true;
  PSA.renderTodo(); abrir(tarjeta); $('seguimiento-tab-registros').click();
  check($('seguimiento-nuevo').disabled &&
    Array.from($('seguimiento-lista').querySelectorAll('button')).every(boton => boton.disabled),
  'Seguimiento: tarjeta archivada permite consulta y bloquea escrituras');
  $('seguimiento-cerrar').click();
  return { resultados, tarjetaId: tarjeta, otraId: otra };
};

window.probarObjetivosListado = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  const casos = [
    ['Una línea', 'A', false],
    ['Dos líneas', 'A\nB', false],
    ['Cinco líneas', 'A\nB\nC\nD\nE', false],
    ['Más de cinco líneas', 'A\nB\nC\nD\nE\nF\nG\nH', true],
    ['Palabra larga', 'Anticonstitucionalmente'.repeat(30), true],
    ['Texto extenso', 'Coordinar las actividades y verificar el cumplimiento de los objetivos. '.repeat(60), true]
  ];
  for (const [nombre, objetivo] of casos) {
    await PSA.DB.saveProyecto({
      id: PSA.genId(), nombre, responsable: 'Prueba', division: '', inicio: '2026-11-12',
      meta: '', fin: '', estado: 'En curso', avance: 0, implementacion: 'No iniciado',
      cumplimiento: 'En curso (pendiente de evaluar)', objetivo, resultado: 'Sin cambios', observaciones: ''
    }, true);
  }
  PSA.Proyectos.renderTabla();
  PSA.cambiarTab('v-proyectos', 'v-proyectos');
  const originales = JSON.stringify(PSA.DB.getProyectos());
  for (const [nombre, objetivo, recortado] of casos) {
    const fila = Array.from(document.querySelectorAll('#tabla-proyectos-body tr'))
      .find(elemento => elemento.querySelector('strong').textContent === nombre);
    const celda = fila.querySelector('.project-objective');
    const texto = celda.querySelector('.project-objective-text');
    const estilo = getComputedStyle(texto);
    check(texto.textContent === objetivo && estilo.webkitLineClamp === '5',
      'Objetivo: ' + nombre + ' conserva el texto completo y el límite de cinco líneas');
    check(Math.abs(texto.clientHeight - parseFloat(estilo.lineHeight) * 5) <= 1,
      'Objetivo: ' + nombre + ' mantiene la altura reservada uniforme');
    check((texto.scrollHeight > texto.clientHeight + 1) === recortado && texto.scrollWidth <= texto.clientWidth + 1,
      'Objetivo: ' + nombre + ' solo recorta al superar cinco líneas y no desborda horizontalmente');
    check(getComputedStyle(celda).display === 'table-cell' && fila.querySelector('.project-result').textContent === 'Sin cambios',
      'Objetivo: ' + nombre + ' conserva la celda y las columnas vecinas');
    fila.querySelector('.row-actions button').click();
    check(document.getElementById('p-objetivo').value === objetivo &&
      getComputedStyle(document.getElementById('p-objetivo')).webkitLineClamp === 'none',
    'Objetivo: ' + nombre + ' se carga íntegro y sin recorte en edición');
    PSA.Proyectos.limpiarForm();
  }
  check(JSON.stringify(PSA.DB.getProyectos()) === originales, 'Objetivo: consultar y editar no modifica los datos almacenados');
  return { resultados };
};

window.probarAcordeonTableros = function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const disparadores = Array.from(document.querySelectorAll('#v-tableros [data-board-accordion-trigger]'));
  const abiertas = () => disparadores.filter(boton => boton.getAttribute('aria-expanded') === 'true');
  const ids = ['tableros', 'catalogos', 'movimientos'];
  const titulos = ['Tableros de proyectos', 'Catálogos de responsables y etiquetas', 'Movimiento de tarjetas seleccionadas'];
  check(disparadores.length === 3 &&
    disparadores.map(boton => boton.dataset.boardAccordionTrigger).join(',') === ids.join(',') &&
    disparadores.map(boton => boton.textContent.trim()).join('|') === titulos.join('|'),
  'Acordeón: conserva las tres secciones funcionales en orden');
  check(abiertas().length === 1 && abiertas()[0].dataset.boardAccordionTrigger === 'tableros',
    'Acordeón: inicia únicamente con Tableros de proyectos expandido');
  for (const id of [...ids.slice(1), 'tableros', 'movimientos', 'catalogos', 'tableros']) {
    const boton = disparadores.find(control => control.dataset.boardAccordionTrigger === id);
    boton.click();
    const panel = document.getElementById(boton.getAttribute('aria-controls'));
    check(abiertas().length === 1 && abiertas()[0] === boton,
      'Acordeón: ' + id + ' queda como única sección expandida');
    check(!panel.hasAttribute('inert') && panel.getAttribute('aria-hidden') === 'false' &&
      disparadores.filter(control => control !== boton).every(control => {
        const otroPanel = document.getElementById(control.getAttribute('aria-controls'));
        return control.getAttribute('aria-expanded') === 'false' && otroPanel.hasAttribute('inert') &&
          otroPanel.getAttribute('aria-hidden') === 'true';
      }), 'Acordeón: sincroniza accesibilidad al abrir ' + id);
  }
  const panelTableros = document.querySelector('#board-accordion-tableros');
  const panelCatalogos = document.querySelector('#board-accordion-catalogos');
  const panelMovimientos = document.querySelector('#board-accordion-movimientos');
  check(panelTableros.querySelector('#tableros-catalogo') && panelTableros.querySelector('#tablero-detalle') &&
    panelTableros.querySelector('#tablero-columnas') && panelCatalogos.querySelector('#catalogo-responsables') &&
    panelCatalogos.querySelector('#catalogo-etiquetas') && panelMovimientos.querySelector('#tablero-seleccion-movimiento'),
  'Acordeón: cada contenido permanece en su sección funcional');
  check(['mover-seleccion-anterior', 'mover-seleccion-siguiente', 'mover-seleccion-destino', 'cancelar-seleccion']
    .every(accion => panelMovimientos.querySelector(`[data-accion="${accion}"]`)),
  'Acordeón: conserva los controles de movimiento de tarjetas seleccionadas');
  check(!disparadores.some(boton => boton.textContent.includes('Control de convocatorias')) &&
    panelTableros.querySelector('#tablero-titulo'),
  'Acordeón: los nombres de tablero se renderizan en el detalle y no como secciones');
  disparadores[0].click();
  return resultados;
};

window.probarInterfazTableros = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const $ = selector => document.querySelector(selector);
  const click = selector => {
    const boton = $(selector);
    if (!boton || boton.disabled) throw new Error('Acción no disponible: ' + selector);
    boton.click();
  };
  const cambiar = (selector, valor) => {
    const control = $(selector);
    control.value = valor;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const valor = (nombre, dato) => { $('#trabajo-form [name="' + nombre + '"]').value = dato; };
  const esperar = async () => {
    for (let i = 0; i < 1000; i++) {
      if (!PSA.DB.ocupado) { await Promise.resolve(); return; }
      await Promise.resolve();
    }
    throw new Error('La escritura no finalizó.');
  };
  const guardar = async () => {
    $('#trabajo-form').requestSubmit();
    await esperar();
  };
  const accion = (tipo, id) => '[data-accion="' + tipo + '"]' + (id ? '[data-id="' + id + '"]' : '');
  const cancelar = () => click('#trabajo-dialog-cancelar');
  const modal = () => $('#trabajo-dialog').open;

  await window.prepararPruebaTableros();
  PSA.cambiarTab('v-tableros', 'v-tableros');
  check($('#tableros-catalogo').textContent.includes('Primero cree un proyecto'), 'Estado vacío sin proyectos');
  check($(accion('nuevo-tablero')).disabled, 'Crear tablero requiere proyecto real');
  PSA.cambiarTab('v-proyectos', 'v-proyectos');
  $('#p-nombre').value = 'Proyecto UI aislado';
  $('#p-responsable').value = 'Responsable histórico';
  $('#p-inicio').value = '2026-10-24';
  await PSA.Proyectos.guardarProyecto();
  const proyecto = PSA.DB.getProyectos()[0];
  click('#tabla-proyectos-body button:nth-child(2)');
  check($('#v-tableros').classList.contains('active') && $('#tableros-proyecto').value === proyecto.id, 'Abrir tableros desde proyecto existente');
  check($('nav.tabs [data-view="v-tableros"]').getAttribute('aria-selected') === 'true', 'Navegación con estado ARIA');

  click(accion('nuevo-tablero'));
  valor('nombre', '   ');
  await guardar();
  check(modal() && $('#trabajo-dialog-error').textContent.includes('obligatorio'), 'Validación de nombre de tablero');
  valor('nombre', 'Operaciones <img src=x onerror="window.__inyeccion=1">');
  const descripcionTablero = "Descripción O'Brien\n" + Array.from({ length: 9 }, (_, indice) => 'Línea ' + (indice + 2)).join('\n');
  valor('descripcion', descripcionTablero);
  await guardar();
  const tablero = PSA.Trabajo.getTableros()[0];
  check(!modal() && tablero.proyecto_id === proyecto.id, 'Crear tablero asociado y cerrar tras persistir');
  check(document.querySelectorAll('.kanban-list').length === 5, 'Cinco listas iniciales en columnas');
  check(!$('#tableros-catalogo img') && !window.__inyeccion, 'Nombre de tablero escapado');
  check(!$('.board-preview').textContent.includes(descripcionTablero) && !$('#tablero-descripcion'),
    'Catálogo y detalle: descripción no aparece en línea');
  click(accion('info-tablero', tablero.id));
  check(!$('#tablero-ficha').hidden && $('#tablero-ficha-contenido dd').textContent === descripcionTablero &&
    !modal(), 'Ficha informativa muestra la descripción completa sin editor');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check($('#tablero-ficha').hidden, 'Ficha informativa cierra con Escape');
  click(accion('info-tablero', tablero.id));
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  check($('#tablero-ficha').hidden, 'Ficha informativa cierra con clic exterior');
  const accionesTablero = Array.from(document.querySelectorAll('.board-preview-actions > button'));
  check(accionesTablero.length === 3 && accionesTablero.map(boton => boton.dataset.accion).join(',') === 'abrir,tablero,archivo-tablero' &&
    accionesTablero.map(boton => boton.getAttribute('aria-label')).join('|') === 'Abrir tablero|Editar tablero|Archivar tablero' &&
    accionesTablero.every(boton => boton.querySelector('svg[aria-hidden="true"]') &&
      boton.querySelector('.board-preview-tooltip').textContent === boton.getAttribute('aria-label')),
  'Catálogo: conserva tres acciones SVG con etiquetas y tooltips exactos');
  click(accion('abrir', tablero.id));
  check(!$('#tablero-detalle').textContent.includes(descripcionTablero) &&
    PSA.Trabajo.getTableros()[0].descripcion === descripcionTablero,
  'Detalle: oculta la descripción sin modificarla');

  click(accion('editar-tablero-actual'));
  check($('#trabajo-form [name="proyecto_id"]').disabled, 'No cambiar proyecto al editar tablero');
  valor('nombre', 'Control de convocatorias');
  await guardar();
  check(PSA.Trabajo.getTableros()[0].nombre === 'Control de convocatorias', 'Editar tablero');
  check($('#tablero-titulo').textContent === 'Control de convocatorias' &&
    !document.querySelector('[data-board-accordion-trigger="convocatorias"]'),
  'Control de convocatorias se renderiza como nombre dinámico del tablero');
  window.probarAcordeonTableros().forEach(resultado => resultados.push(resultado));

  click(accion('nueva-lista'));
  valor('nombre', 'Personalizada <b>literal</b>');
  valor('categoria', 'en_revision');
  await guardar();
  const lista = PSA.Trabajo.getListas(tablero.id).find(l => l.nombre.includes('Personalizada'));
  check(!!lista && lista.categoria === 'en_revision', 'Crear lista con nombre libre');
  click(accion('lista', lista.id));
  valor('nombre', 'Lista renombrada');
  await guardar();
  check(PSA.Trabajo.getListas(tablero.id).find(l => l.id === lista.id).nombre === 'Lista renombrada', 'Renombrar lista');
  const menuEtapa = document.querySelector(`.kanban-list[data-list-id="${CSS.escape(lista.id)}"] .work-list-menu`);
  const accionesEtapa = Array.from(menuEtapa.querySelectorAll('.work-list-menu-panel > button'));
  check(accionesEtapa.map(boton => boton.dataset.accion).join(',') ===
    'lista,color-lista,lista-anterior,lista-siguiente,seleccionar-etapa,archivo-lista' &&
    accionesEtapa.every(boton => boton.querySelector('svg[aria-hidden="true"]') &&
      boton.getAttribute('aria-label') === boton.querySelector('.work-list-menu-tooltip').textContent),
  'Etapas: acciones y color con iconos, etiquetas y tooltips coincidentes');
  check(!!menuEtapa && !!menuEtapa.querySelector('[data-accion="lista"]') &&
    !!menuEtapa.querySelector('[data-accion="lista-anterior"]') &&
    !!menuEtapa.querySelector('[data-accion="seleccionar-etapa"]') &&
    !!menuEtapa.querySelector('[data-accion="archivo-lista"]'),
  'Etapas compactas: acciones administrativas agrupadas en menú contextual');
  check(!document.querySelector('.kanban-list > .actions [data-accion="lista"]') &&
    !!document.querySelector('.kanban-list-footer [data-accion="nueva-tarjeta"]'),
  'Etapas compactas: se retiran controles permanentes y se conserva crear tarjeta');
  const cabeceraEtapa = document.querySelector('.kanban-list[data-list-id="' + lista.id + '"] .kanban-list-heading');
  check(getComputedStyle(cabeceraEtapa.querySelector('h3')).color === 'rgb(255, 255, 255)',
    'Cabecera de etapa: nombre blanco y legible');
  check(cabeceraEtapa.querySelector('.work-meta').textContent.trim() === '0 tarjetas visibles',
    'Cabecera de etapa: contador cero sin repetir el nombre');
  menuEtapa.querySelector('summary').click();
  check(menuEtapa.open, 'Etapas compactas: abrir menú contextual');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(!menuEtapa.open && document.activeElement === menuEtapa.querySelector('summary'),
    'Etapas compactas: Escape cierra el menú y devuelve el foco');
  menuEtapa.querySelector('summary').click();
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  check(!menuEtapa.open, 'Etapas compactas: clic externo cierra el menú');
  click(accion('lista-anterior', lista.id)); await esperar();
  check(PSA.Trabajo.getListas(tablero.id)[4].id === lista.id, 'Reordenar listas con persistencia');

  const responsable = await PSA.Trabajo.guardarResponsable({ nombre: 'Persona del catálogo' });
  PSA.renderTodo();
  click(accion('nueva-tarjeta', lista.id));
  valor('titulo', '   ');
  await guardar();
  check(modal() && $('#trabajo-dialog-error').textContent.includes('obligatorio'), 'Validación de título de tarjeta');
  valor('titulo', 'Tarjeta <script>window.__inyeccion=1</script>');
  valor('descripcion', 'Descripción persistente');
  valor('responsable_id', responsable);
  valor('prioridad', 'Urgente');
  valor('inicio', '2026-10-24');
  valor('vencimiento', '2026-10-23');
  await guardar();
  check(modal() && $('#trabajo-dialog-error').textContent.includes('posterior'), 'Validación de rango de fechas');
  valor('inicio', '2020-01-01');
  valor('vencimiento', '2020-01-02');
  valor('observaciones', 'Observación de prueba');
  await guardar();
  const tarjeta = PSA.Trabajo.getTarjetas()[0];
  check(tarjeta.lista_id === lista.id && tarjeta.responsable_id === responsable, 'Asociaciones correctas de tarjeta');
  check(document.querySelector('.kanban-list[data-list-id="' + lista.id + '"] .kanban-list-heading .work-meta')
    .textContent.trim() === '1 tarjeta visible',
    'Cabecera de etapa: contador singular actualizado al crear tarjeta');
  check(!$('#tablero-columnas script') && !window.__inyeccion, 'Título de tarjeta escapado');
  check(!!$('.work-priority-high') && !!$('.work-overdue'), 'Indicadores de prioridad y vencimiento');
  const tarjetaCompacta = $('.work-card[data-card-id="' + tarjeta.id + '"]');
  check(!!tarjetaCompacta.querySelector('.work-card-menu > summary') &&
    !tarjetaCompacta.querySelector('.work-card-menu').open,
    'Tarjeta compacta: menú contextual cerrado inicialmente');
  check(tarjetaCompacta.querySelector('.work-card-primary').textContent.includes('Crítica') &&
    tarjetaCompacta.querySelector('.work-card-primary').textContent.includes('Vencida'),
    'Tarjeta compacta: prioridad y vencimiento permanecen visibles');
  const accionesMenuTarjeta = Array.from(tarjetaCompacta.querySelectorAll('.work-card-menu-panel > button'));
  check(accionesMenuTarjeta.length === 3 &&
    accionesMenuTarjeta.map(boton => boton.dataset.accion).join(',') === 'historial-tarjeta,tarjeta,archivo-tarjeta',
    'Tarjeta compacta: menú limitado a historial, edición y archivado');
  check(accionesMenuTarjeta.every(boton => boton.querySelector('svg[aria-hidden="true"]') &&
    boton.getAttribute('aria-label') === boton.querySelector('[role="tooltip"]').textContent),
  'Tarjeta compacta: acciones iconográficas con etiquetas y tooltips accesibles');
  tarjetaCompacta.querySelector('.work-card-menu > summary').click();
  check(!!tarjetaCompacta.querySelector('.work-card-menu').open,
    'Tarjeta compacta: menú contextual abre con ratón');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(!tarjetaCompacta.querySelector('.work-card-menu').open,
    'Tarjeta compacta: Escape cierra menú');
  tarjetaCompacta.querySelector('.work-card-menu > summary').click();
  document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  check(!tarjetaCompacta.querySelector('.work-card-menu').open,
    'Tarjeta compacta: clic fuera cierra el menú');
  click(accion('lista', lista.id));
  check($('#trabajo-form [name="categoria"]').disabled, 'Categoría protegida cuando hay tarjetas');
  cancelar();
  click(accion('tarjeta', tarjeta.id));
  check($('#trabajo-form [name="descripcion"]').value === 'Descripción persistente', 'Consultar detalle sin perder tablero');
  valor('titulo', 'Cambio confirmado');
  $('#trabajo-form [name="completada"]').checked = true;
  let liberar;
  window.__archivoPruebaTableros.esperar = new Promise(resolve => { liberar = resolve; });
  $('#trabajo-form').requestSubmit();
  await Promise.resolve();
  check(PSA.DB.ocupado && $('#trabajo-dialog-cancelar').disabled &&
    $('#trabajo-dialog-estado').textContent.includes('Guardando'), 'Bloqueo y estado durante guardado');
  check(PSA.Trabajo.getTarjetas()[0].titulo === tarjeta.titulo && modal(), 'No publicar ni cerrar antes de confirmar escritura');
  liberar(); await esperar();
  window.__archivoPruebaTableros.esperar = null;
  check(!modal() && PSA.Trabajo.getTarjetas()[0].completada === 1, 'Edición y completitud confirmadas');

  click(accion('tarjeta', tarjeta.id));
  valor('titulo', 'No debe persistir');
  window.__archivoPruebaTableros.fallo = true;
  await guardar();
  check(modal() && $('#trabajo-dialog-error').textContent.includes('Disco sin espacio') &&
    $('#trabajo-form [name="titulo"]').value === 'No debe persistir', 'Error de disco conserva formulario');
  check(PSA.Trabajo.getTarjetas()[0].titulo === 'Cambio confirmado', 'Error de disco conserva estado visible');
  window.__archivoPruebaTableros.fallo = false;
  valor('titulo', 'Reintento confirmado'); await guardar();
  check(!modal() && PSA.Trabajo.getTarjetas()[0].titulo === 'Reintento confirmado', 'Reintentar guardado');

  click(accion('archivo-tarjeta', tarjeta.id)); await esperar();
  check(!$(accion('tarjeta', tarjeta.id)), 'Archivar tarjeta la oculta del trabajo activo');
  cambiar('#tablero-ver-archivados', '');
  $('#tablero-ver-archivados').checked = true;
  $('#tablero-ver-archivados').dispatchEvent(new Event('change'));
  click('.work-card h4 ' + accion('tarjeta', tarjeta.id));
  check($('#trabajo-form [name="titulo"]').disabled, 'Detalle archivado en solo lectura');
  cancelar();
  click(accion('archivo-tarjeta', tarjeta.id)); await esperar();
  check(PSA.Trabajo.getTarjetas()[0].archivada === 0, 'Restaurar tarjeta');

  click(accion('archivo-lista', lista.id)); await esperar();
  check(PSA.Trabajo.getListas(tablero.id).find(l => l.id === lista.id).archivado === 1, 'Archivar lista');
  check($(accion('nueva-tarjeta', lista.id)).disabled, 'Lista archivada no admite nuevas tarjetas');
  click(accion('archivo-lista', lista.id)); await esperar();
  check(PSA.Trabajo.getListas(tablero.id).find(l => l.id === lista.id).archivado === 0, 'Restaurar lista');

  click(accion('archivo-tablero', tablero.id)); await esperar();
  check(!$('#tableros-catalogo ' + accion('abrir', tablero.id)), 'Archivar tablero lo oculta del catálogo activo');
  $('#tableros-archivados').checked = true;
  $('#tableros-archivados').dispatchEvent(new Event('change'));
  click(accion('abrir', tablero.id));
  check($(accion('nueva-lista')).disabled, 'Tablero archivado solo consultable');
  click(accion('archivo-tablero', tablero.id)); await esperar();
  check(PSA.Trabajo.getTableros()[0].archivado === 0, 'Restaurar tablero');
  for (const fila of PSA.Trabajo.getListas(tablero.id)) await PSA.Trabajo.archivar('lista', fila.id, true);
  $('#tablero-ver-archivados').checked = false;
  PSA.renderTodo();
  check($('#tablero-columnas').textContent.includes('Cree la primera lista'), 'Estado vacío sin listas visibles');
  for (const fila of PSA.Trabajo.getListas(tablero.id)) await PSA.Trabajo.archivar('lista', fila.id, false);
  PSA.renderTodo();

  PSA.cambiarTab('v-proyectos', 'v-proyectos');
  $('#filtro-p-texto').value = 'No coincide'; PSA.Proyectos.renderTabla();
  check(document.querySelectorAll('#tabla-proyectos-body tr').length === 0, 'Filtros históricos conservados');
  PSA.Proyectos.limpiarFiltros();
  check(document.querySelector('#dash-estado .num').textContent === '1', 'Dashboard de proyectos conservado');
  PSA.Proyectos.editarProyecto(proyecto.id);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  check(PSA.Proyectos.editandoId === null, 'Esc histórico conservado');

  const anterior = URL.createObjectURL;
  const anteriorClick = HTMLAnchorElement.prototype.click;
  let descarga;
  URL.createObjectURL = blob => { descarga = blob; return 'blob:prueba-aislada'; };
  HTMLAnchorElement.prototype.click = function () {};
  try {
    PSA.Proyectos.exportarCSV();
    check((await descarga.text()).includes('Proyecto UI aislado'), 'CSV histórico conservado');
    PSA.Proyectos.exportarDB();
    check(new TextDecoder().decode(new Uint8Array(await descarga.arrayBuffer()).slice(0, 16)) === 'SQLite format 3\0', 'Exportación SQLite conservada');
  } finally {
    URL.createObjectURL = anterior;
    HTMLAnchorElement.prototype.click = anteriorClick;
  }
  return {
    resultados, tableroId: tablero.id, tarjetaId: tarjeta.id, listaId: lista.id, proyectoId: proyecto.id,
    orden: PSA.Trabajo.getListas(tablero.id).map(l => l.id)
  };
};

window.verificarReaperturaTableros = function (anterior) {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const tablero = PSA.Trabajo.getTableros().find(t => t.id === anterior.tableroId);
  const tarjeta = PSA.Trabajo.getTarjetas().find(t => t.id === anterior.tarjetaId);
  check(tablero && tablero.nombre === 'Control de convocatorias', 'Tablero editado conservado al recargar');
  check(tarjeta && tarjeta.titulo === 'Reintento confirmado' && tarjeta.completada === 1, 'Tarjeta editada conservada al recargar');
  check(tarjeta.lista_id === anterior.listaId && tarjeta.proyecto_id === anterior.proyectoId, 'Relaciones conservadas al recargar');
  check(JSON.stringify(PSA.Trabajo.getListas(tablero.id).map(l => l.id)) === JSON.stringify(anterior.orden), 'Orden de listas conservado al recargar');
  PSA.Tableros.abrirProyecto(anterior.proyectoId);
  document.querySelector('[data-accion="abrir"]').click();
  check(document.querySelectorAll('.kanban-list').length === 6 && document.querySelectorAll('.work-card').length === 1, 'Kanban reconstruido desde SQLite al recargar');
  check(PSA.DB.getProyectos()[0].responsable === 'Responsable histórico', 'Proyecto histórico conservado al recargar');
  return resultados;
};

window.verificarDisenoTableros = async function () {
  const tablero = PSA.Trabajo.getTableros()[0];
  const proyecto = PSA.DB.getProyectos().find(p => p.id === tablero.proyecto_id);
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre + ' a ' + innerWidth + ' px');
    resultados.push(nombre);
  };
  try {
    await PSA.DB.saveProyecto({ ...proyecto, nombre: 'P'.repeat(200) }, false);
    await PSA.Trabajo.guardarTablero({ id: tablero.id, nombre: 'T'.repeat(200) });
    PSA.Tableros.abrirProyecto(proyecto.id);
    document.querySelector('[data-accion="abrir"]').click();
    const ancho = document.documentElement.clientWidth;
    check(document.documentElement.scrollWidth <= ancho, 'Nombres largos sin desborde de página');
    const kanban = document.querySelector('#tablero-columnas');
    check(kanban.scrollWidth > kanban.clientWidth, 'Desplazamiento limitado a las columnas');
    const boton = document.querySelector('[data-accion="tarjeta"]');
    boton.focus();
    boton.click();
    const dialog = document.querySelector('#trabajo-dialog');
    const rect = dialog.getBoundingClientRect();
    check(rect.left >= 0 && rect.right <= ancho && dialog.scrollWidth <= dialog.clientWidth, 'Diálogo sin desborde horizontal');
    const columnas = getComputedStyle(document.querySelector('#trabajo-dialog .grid')).gridTemplateColumns.split(' ').length;
    check(columnas === (innerWidth <= 600 ? 1 : 2), 'Grilla del editor adaptable');
    check(getComputedStyle(document.querySelector('#tableros-archivados')).minWidth === '0px', 'Checkbox sin ancho mínimo heredado');
    document.querySelector('#trabajo-dialog-cancelar').click();
    return { ancho: innerWidth, resultados };
  } finally {
    if (document.querySelector('#trabajo-dialog').open) document.querySelector('#trabajo-dialog-cancelar').click();
    await PSA.DB.saveProyecto(proyecto, false);
    await PSA.Trabajo.guardarTablero({ id: tablero.id, nombre: tablero.nombre });
    PSA.renderTodo();
  }
};

window.verificarCambioBaseTableros = async function () {
  const original = window.__archivoPruebaTableros;
  const selector = window.showDirectoryPicker;
  const tablero = PSA.Trabajo.getTableros()[0];
  const filtro = document.querySelector('#tableros-proyecto').value;
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const elegir = archivo => async () => ({ kind: 'directory', name: 'Otra prueba', async getFileHandle(nombre, opciones) {
    if (!archivo.datos.length && !opciones?.create) throw new DOMException('No existe', 'NotFoundError');
    return archivo;
  } });
  try {
    window.showDirectoryPicker = async () => { throw new DOMException('Cancelado', 'AbortError'); };
    await PSA.gestionarConexionDB(true);
    check(document.querySelector('#tableros-proyecto').value === filtro &&
      document.querySelector('#tablero-titulo').textContent === tablero.nombre, 'Cancelar conexión conserva selección');
    window.showDirectoryPicker = elegir({ ...original, datos: new Uint8Array([1, 2, 3]) });
    await PSA.gestionarConexionDB(true);
    check(PSA.Trabajo.getTableros()[0].id === tablero.id &&
      document.querySelector('#tablero-titulo').textContent === tablero.nombre, 'Base inválida conserva datos y detalle');
    window.showDirectoryPicker = elegir({ ...original, datos: new Uint8Array() });
    await PSA.gestionarConexionDB(true);
    check(PSA.Trabajo.getTableros().length === 0 && document.querySelector('#tableros-proyecto').value === '' &&
      document.querySelector('#tablero-detalle').classList.contains('hidden'), 'Cambio confirmado reinicia selección y detalle');
    window.showDirectoryPicker = selector;
    await PSA.gestionarConexionDB(true);
    check(PSA.Trabajo.getTableros()[0].id === tablero.id && PSA.Trabajo.getTarjetas().length === 1,
      'Volver a la base original conserva sus entidades sin mezclarlas');
    return resultados;
  } finally {
    window.showDirectoryPicker = selector;
  }
};

window.probarMovimientoTarjetas = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const $ = selector => document.querySelector(selector);
  const accion = (nombre, id) => Array.from(document.querySelectorAll('[data-accion="' + nombre + '"]'))
    .find(boton => boton.dataset.id === id);
  const esperar = async () => {
    for (let i = 0; i < 1000; i++) {
      if (!PSA.DB.ocupado) { await Promise.resolve(); return; }
      await Promise.resolve();
    }
    throw new Error('La escritura de movimiento no finalizó.');
  };
  await prepararPruebaTableros();
  const proyecto = {
    id: PSA.genId(), nombre: 'Prueba de movimiento', responsable: 'Responsable',
    division: '', inicio: '2026-10-25', meta: '', fin: '', estado: 'En curso',
    avance: 25, implementacion: 'No iniciado',
    cumplimiento: 'En curso (pendiente de evaluar)', objetivo: '', resultado: '', observaciones: ''
  };
  await PSA.DB.saveProyecto(proyecto, true);
  const tableroId = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Movimiento individual y múltiple' });
  const listas = PSA.Trabajo.getListas(tableroId);
  const origen = listas[0], siguiente = listas[1], especifica = listas[2], destinoMultiple = listas[3], ultima = listas[4];
  const ids = [];
  for (const titulo of ['A', 'B', 'C', 'D', 'E']) {
    ids.push(await PSA.Trabajo.guardarTarjeta({ lista_id: origen.id, titulo }));
  }
  const preexistentes = [];
  for (const titulo of ['X', 'Y']) {
    preexistentes.push(await PSA.Trabajo.guardarTarjeta({ lista_id: siguiente.id, titulo }));
  }
  PSA.Tableros.abrirProyecto(proyecto.id);
  accion('abrir', tableroId).click();
  await PSA.Trabajo.moverTarjeta(ids[4], especifica.id, 0);
  PSA.Tableros.render();

  for (const id of [ids[3], ids[1]]) {
    const control = Array.from(document.querySelectorAll('.tarjeta-seleccion')).find(item => item.dataset.id === id);
    control.checked = true;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }
  check($('#tablero-seleccion-cantidad').textContent === '2 tarjetas seleccionadas', 'Conteo visible de selección múltiple');
  accion('mover-seleccion-destino').click();
  await esperar();
  check($('#tableros-error').textContent.includes('Seleccione una etapa de destino'),
    'Destino específico múltiple obligatorio');
  $('#tablero-seleccion-destino').value = destinoMultiple.id;
  accion('mover-seleccion-destino').click();
  await esperar();
  check(JSON.stringify(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === destinoMultiple.id).map(t => t.id)) ===
    JSON.stringify([ids[1], ids[3]]), 'Solo las seleccionadas se mueven al destino específico en orden original');
  check(JSON.stringify(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === origen.id).map(t => t.id)) ===
    JSON.stringify([ids[0], ids[2]]), 'No seleccionadas mantienen su orden tras movimiento múltiple');
  check(JSON.stringify(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === origen.id).map(t => t.posicion)) ===
    JSON.stringify([0, 2]), 'Movimiento múltiple no renumera las posiciones no seleccionadas');
  check($('#tablero-seleccion-cantidad').textContent === '0 tarjetas seleccionadas', 'Movimiento exitoso limpia selección');

  accion('seleccionar-etapa', destinoMultiple.id).click();
  check($('#tablero-seleccion-cantidad').textContent === '2 tarjetas seleccionadas' &&
    Array.from(document.querySelectorAll('.tarjeta-seleccion')).filter(control => control.checked).length === 2,
  'Seleccionar todas las tarjetas de una etapa');
  accion('mover-seleccion-anterior').click();
  await esperar();
  check(JSON.stringify(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === especifica.id).map(t => t.id)) ===
    JSON.stringify([ids[4], ids[1], ids[3]]), 'Movimiento múltiple a etapa anterior preserva el orden seleccionado');
  check(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === destinoMultiple.id).length === 0,
    'Las tarjetas no seleccionadas no se trasladan con la etapa');

  const checkboxes = Array.from(document.querySelectorAll('.tarjeta-seleccion'));
  const tarjetaA = checkboxes.find(control => control.dataset.id === ids[0]);
  tarjetaA.checked = true;
  tarjetaA.dispatchEvent(new Event('change', { bubbles: true }));
  check($('#tablero-seleccion-cantidad').textContent === '1 tarjeta seleccionada',
    'Seleccionar una sola tarjeta actualiza el contador');
  const desmarcarA = Array.from(document.querySelectorAll('.tarjeta-seleccion')).find(control => control.dataset.id === ids[0]);
  desmarcarA.checked = false;
  desmarcarA.dispatchEvent(new Event('change', { bubbles: true }));
  check($('#tablero-seleccion-cantidad').textContent === '0 tarjetas seleccionadas',
    'Desmarcar una tarjeta la quita de la selección');
  for (const id of [ids[0], ids[2]]) {
    const control = Array.from(document.querySelectorAll('.tarjeta-seleccion')).find(item => item.dataset.id === id);
    control.checked = true;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }
  accion('cancelar-seleccion').click();
  check($('#tablero-seleccion-cantidad').textContent === '0 tarjetas seleccionadas' &&
    Array.from(document.querySelectorAll('.tarjeta-seleccion')).every(control => !control.checked),
  'Cancelar selección desmarca todas las tarjetas');
  accion('mover-seleccion-siguiente').click();
  await Promise.resolve();
  await Promise.resolve();
  check($('#tableros-error').textContent.includes('Seleccione al menos una tarjeta'),
    'Movimiento múltiple sin selección muestra mensaje y no cambia datos');

  const seleccionables = [ids[1], ids[3]];
  for (const id of seleccionables) {
    const control = Array.from(document.querySelectorAll('.tarjeta-seleccion')).find(item => item.dataset.id === id);
    control.checked = true;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }
  $('#tablero-seleccion-destino').value = ultima.id;
  const antesFallo = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  window.__archivoPruebaTableros.falloCierre = true;
  accion('mover-seleccion-destino').click();
  await esperar();
  check($('#tableros-error').textContent.includes('cerrar') &&
    JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) === JSON.stringify(antesFallo),
  'Fallo de escritura no aplica movimientos parciales y mantiene selección');
  window.__archivoPruebaTableros.falloCierre = false;
  accion('mover-seleccion-destino').click();
  await esperar();
  check(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === ultima.id).map(t => t.id).join(',') === ids.slice(1, 4).filter(id => id === ids[1] || id === ids[3]).join(','),
    'Reintento mueve únicamente tarjetas seleccionadas');
  check(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === especifica.id).map(t => t.id).join(',') === ids[4],
    'Tarjetas restantes mantienen su etapa y orden tras reintento');
  accion('seleccionar-etapa', origen.id).click();
  check($('#tablero-seleccion-cantidad').textContent === '2 tarjetas seleccionadas',
    'Seleccionar etapa completa antes del movimiento siguiente');
  accion('mover-seleccion-siguiente').click();
  await esperar();
  check(JSON.stringify(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === siguiente.id).map(t => t.id)) ===
    JSON.stringify([...preexistentes, ids[0], ids[2]]) &&
    JSON.stringify(PSA.Trabajo.getTarjetas().filter(t => t.lista_id === siguiente.id).map(t => t.posicion)) ===
    JSON.stringify([0, 1, 2, 3]), 'Mover selección a etapa siguiente conserva el orden y el destino');

  const ordenFinal = PSA.Trabajo.getListas(tableroId).map(l => l.id);
  const ubicaciones = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  const archivo = Array.from(window.__archivoPruebaTableros.datos);
  return {
    resultados, proyectoId: proyecto.id, tableroId, tarjetas: ids, listas: listas.map(l => l.id),
    ordenFinal, ubicaciones, archivo
  };
};

window.verificarReaperturaMovimiento = function (anterior) {
  const actuales = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  if (JSON.stringify(actuales) !== JSON.stringify(anterior.ubicaciones)) {
    throw new Error('El orden y las etapas de tarjetas no sobrevivieron a la reapertura.');
  }
  if (JSON.stringify(PSA.Trabajo.getListas(anterior.tableroId).map(l => l.id)) !== JSON.stringify(anterior.ordenFinal)) {
    throw new Error('El orden del tablero cambió al reabrir.');
  }
  PSA.Tableros.abrirProyecto(anterior.proyectoId);
  document.querySelector('[data-accion="abrir"]').click();
  return 'Ubicaciones, posiciones y orden de listas persistidos al reabrir';
};

window.probarFase5Tableros = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const $ = selector => document.querySelector(selector);
  const click = accion => {
    const boton = document.querySelector('[data-accion="' + accion + '"]');
    if (!boton || boton.disabled) throw new Error('Acción no disponible: ' + accion);
    boton.click();
  };
  const control = (accion, id) => Array.from(document.querySelectorAll('[data-accion="' + accion + '"]'))
    .find(elemento => elemento.dataset.id === id);
  const esperar = async () => {
    for (let i = 0; i < 1000; i++) {
      if (!PSA.DB.ocupado) { await Promise.resolve(); return; }
      await Promise.resolve();
    }
    throw new Error('La escritura de fase 5 no finalizó.');
  };
  const guardar = async () => { $('#trabajo-form').requestSubmit(); await esperar(); };
  const nuevoProyecto = {
    id: PSA.genId(), nombre: 'Fase 5 UI', responsable: 'Responsable histórico', division: '',
    inicio: '2026-10-25', meta: '', fin: '', estado: 'En curso', avance: 0,
    implementacion: 'No iniciado', cumplimiento: 'En curso (pendiente de evaluar)',
    objetivo: '', resultado: '', observaciones: ''
  };
  await window.prepararPruebaTableros();
  await PSA.DB.saveProyecto(nuevoProyecto, true);
  PSA.cambiarTab('v-tableros', 'v-tableros');

  click('nuevo-responsable');
  $('#trabajo-form [name="nombre"]').value = 'Ana Torres';
  await guardar();
  const ana = PSA.Trabajo.getResponsables().find(fila => fila.nombre === 'Ana Torres');
  click('nuevo-responsable');
  $('#trabajo-form [name="nombre"]').value = 'Luis Díaz';
  await guardar();
  const luis = PSA.Trabajo.getResponsables().find(fila => fila.nombre === 'Luis Díaz');
  check(!!ana && !!luis, 'Administración crea responsables locales');
  click('nuevo-responsable');
  $('#trabajo-form [name="nombre"]').value = ' ana   torres ';
  await guardar();
  check($('#trabajo-dialog-error').textContent.includes('Ya existe') &&
    PSA.Trabajo.getResponsables().length === 2, 'El catálogo rechaza duplicados normalizados');
  $('#trabajo-dialog-cancelar').click();

  click('nueva-etiqueta');
  $('#trabajo-form [name="nombre"]').value = 'Desarrollo';
  $('#trabajo-form [name="color"]').value = '#336699';
  await guardar();
  const desarrollo = PSA.Trabajo.getEtiquetas().find(fila => fila.nombre === 'Desarrollo');
  click('nueva-etiqueta');
  $('#trabajo-form [name="nombre"]').value = 'Urgente';
  $('#trabajo-form [name="color"]').value = '#aa3311';
  await guardar();
  const urgente = PSA.Trabajo.getEtiquetas().find(fila => fila.nombre === 'Urgente');
  check(!!desarrollo && !!urgente, 'Administración crea etiquetas con color');

  const tablero = await PSA.Trabajo.guardarTablero({
    proyecto_id: nuevoProyecto.id, nombre: 'Búsqueda y filtros'
  });
  const listas = PSA.Trabajo.getListas(tablero);
  const [activa, destino] = listas;
  PSA.Tableros.abrirProyecto(nuevoProyecto.id);
  document.querySelector('[data-accion="abrir"][data-id="' + tablero + '"]').click();
  click('nueva-tarjeta');
  $('#trabajo-form [name="titulo"]').value = 'Acta Operativa';
  $('#trabajo-form [name="descripcion"]').value = 'Documento de despliegue urgente';
  $('#trabajo-form [name="responsables"] option[value="' + ana.id + '"]').selected = true;
  $('#trabajo-form [name="responsables"] option[value="' + luis.id + '"]').selected = true;
  $('#trabajo-form [name="etiquetas"] option[value="' + desarrollo.id + '"]').selected = true;
  $('#trabajo-form [name="etiquetas"] option[value="' + urgente.id + '"]').selected = true;
  $('#trabajo-form [name="prioridad"]').value = 'Urgente';
  await guardar();
  const tarjetaActa = PSA.Trabajo.getTarjetas().find(fila => fila.titulo === 'Acta Operativa');
  await PSA.Trabajo.guardarTarjeta({
    lista_id: activa.id, titulo: 'Reunión semanal', descripcion: 'Seguimiento general'
  });
  PSA.Tableros.render();
  check(tarjetaActa.responsables.length === 2 && tarjetaActa.etiquetas.length === 2 &&
    tarjetaActa.prioridad === 'Urgente', 'La tarjeta persiste varias asignaciones y prioridad crítica');

  const ordenAntes = PSA.Trabajo.getTarjetas().map(fila => [fila.id, fila.lista_id, fila.posicion]);
  $('#filtro-tarjetas-texto').value = '  OPERATIVA ';
  $('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 1 &&
    $('#tablero-resultados').textContent.includes('1 de 2'), 'Búsqueda normalizada sin distinguir mayúsculas');
  $('#filtro-tarjetas-texto').value = 'DESPLIEGUE';
  $('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 1, 'Búsqueda por descripción');
  $('#filtro-tarjetas-texto').value = '';
  $('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  $('#filtro-tarjetas-responsable').value = ana.id;
  $('#filtro-tarjetas-responsable').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 1, 'Filtro individual por responsable');
  $('#filtro-tarjetas-responsable').value = '';
  $('#filtro-tarjetas-responsable').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-etiqueta').value = urgente.id;
  $('#filtro-tarjetas-etiqueta').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 1, 'Filtro individual por etiqueta');
  $('#filtro-tarjetas-etiqueta').value = '';
  $('#filtro-tarjetas-etiqueta').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-prioridad').value = 'Urgente';
  $('#filtro-tarjetas-prioridad').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 1, 'Filtro individual por prioridad');
  $('#filtro-tarjetas-prioridad').value = '';
  $('#filtro-tarjetas-prioridad').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-lista').value = activa.id;
  $('#filtro-tarjetas-lista').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 2, 'Filtro individual por etapa');
  $('#filtro-tarjetas-lista').value = '';
  $('#filtro-tarjetas-lista').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-asignacion').value = 'sin';
  $('#filtro-tarjetas-asignacion').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 1 &&
    $('.work-card h4').textContent.includes('Reunión semanal'), 'Filtro individual de tarjetas sin responsables');
  $('#filtro-tarjetas-asignacion').value = '';
  $('#filtro-tarjetas-asignacion').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-texto').value = 'sin coincidencias';
  $('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 0 &&
    $('#tablero-filtros-estado').textContent.includes('No hay tarjetas'), 'Estado vacío con filtros sin resultados');
  $('#filtro-tarjetas-texto').value = '';
  $('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  $('#filtro-tarjetas-texto').value = 'documento';
  $('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  $('#filtro-tarjetas-responsable').value = ana.id;
  $('#filtro-tarjetas-responsable').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-etiqueta').value = desarrollo.id;
  $('#filtro-tarjetas-etiqueta').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-prioridad').value = 'Urgente';
  $('#filtro-tarjetas-prioridad').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-lista').value = activa.id;
  $('#filtro-tarjetas-lista').dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-asignacion').value = 'con';
  $('#filtro-tarjetas-asignacion').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('.work-card').length === 1 &&
    $('.work-card').dataset.cardId === tarjetaActa.id, 'Combina búsqueda, responsable, etiqueta, prioridad, etapa y estado de asignación');
  check(!document.querySelector('.work-drag-handle') &&
    !control('tarjeta-posicion-anterior', tarjetaActa.id),
  'Filtros deshabilitan arrastre/reordenamiento para preservar posiciones ocultas');
  check(JSON.stringify(PSA.Trabajo.getTarjetas().map(fila => [fila.id, fila.lista_id, fila.posicion])) ===
    JSON.stringify(ordenAntes), 'Filtrar no modifica datos ni orden persistido');

  click('limpiar-filtros-tarjetas');
  const tarjetaOculta = PSA.Trabajo.getTarjetas().find(fila => fila.titulo === 'Reunión semanal');
  const seleccion = document.querySelector('.tarjeta-seleccion[data-id="' + tarjetaOculta.id + '"]');
  seleccion.checked = true;
  seleccion.dispatchEvent(new Event('change', { bubbles: true }));
  $('#filtro-tarjetas-texto').value = 'acta';
  $('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  $('#tablero-seleccion-destino').value = destino.id;
  const antesMover = JSON.stringify(PSA.Trabajo.getTarjetas().map(fila => [fila.id, fila.lista_id, fila.posicion]));
  click('mover-seleccion-destino');
  await Promise.resolve();
  check($('#tableros-error').textContent.includes('ocultas') &&
    JSON.stringify(PSA.Trabajo.getTarjetas().map(fila => [fila.id, fila.lista_id, fila.posicion])) === antesMover,
  'Movimiento múltiple rechaza tarjetas ocultas sin alterar el tablero');
  $('#tablero-incluir-seleccion-oculta').checked = true;
  $('#tablero-incluir-seleccion-oculta').dispatchEvent(new Event('change', { bubbles: true }));
  click('mover-seleccion-destino');
  await esperar();
  check(PSA.Trabajo.getTarjetas().find(fila => fila.id === tarjetaOculta.id).lista_id === destino.id,
    'La selección oculta se mueve solo tras confirmación explícita');
  click('limpiar-filtros-tarjetas');
  check($('#tablero-resultados').textContent.includes('2 de 2') &&
    !$('#tablero-columnas').textContent.includes('No hay tarjetas que coincidan'),
  'Limpiar filtros restablece los resultados y permite seguir operando');

  return { resultados, tableroId: tablero, responsables: [ana.id, luis.id], etiquetas: [desarrollo.id, urgente.id] };
};

window.probarArrastreTarjetas = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const $ = selector => document.querySelector(selector);
  const tarjetasDe = listaId => PSA.Trabajo.getTarjetas()
    .filter(t => t.lista_id === listaId && !t.archivada)
    .sort((a, b) => a.posicion - b.posicion || a.id.localeCompare(b.id));
  const control = (accion, id) => Array.from(document.querySelectorAll('[data-accion="' + accion + '"]'))
    .find(elemento => elemento.dataset.id === id);
  const esperar = async () => {
    for (let i = 0; i < 1000; i++) {
      if (!PSA.DB.ocupado) { await Promise.resolve(); return; }
      await Promise.resolve();
    }
    throw new Error('La escritura de arrastre no finalizó.');
  };
  const iniciar = id => {
    const handle = Array.from(document.querySelectorAll('.work-drag-handle'))
      .find(elemento => elemento.closest('.work-card').dataset.cardId === id);
    const transferencia = new DataTransfer();
    handle.dispatchEvent(new DragEvent('dragstart', {
      bubbles: true, cancelable: true, dataTransfer: transferencia
    }));
    return { handle, transferencia };
  };
  const soltar = (id, selector, fraccion = .1) => {
    const { handle, transferencia } = iniciar(id);
    const destino = $(selector);
    if (!destino) throw new Error('No se encontró el destino de prueba: ' + selector);
    const rectangulo = destino.getBoundingClientRect();
    const y = rectangulo.top + rectangulo.height * fraccion;
    const opciones = { bubbles: true, cancelable: true, dataTransfer: transferencia, clientY: y };
    destino.dispatchEvent(new DragEvent('dragover', opciones));
    const listaDestino = destino.closest('.kanban-list');
    check(listaDestino.classList.contains('drop-target') || listaDestino.classList.contains('drop-invalid'),
      'La zona de soltado muestra el estado del destino antes de persistir');
    destino.dispatchEvent(new DragEvent('drop', opciones));
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  };

  await prepararPruebaTableros();
  const proyecto = {
    id: PSA.genId(), nombre: 'Prueba de arrastre', responsable: 'Responsable',
    division: '', inicio: '2026-10-25', meta: '', fin: '', estado: 'En curso',
    avance: 10, implementacion: 'No iniciado',
    cumplimiento: 'En curso (pendiente de evaluar)', objetivo: '', resultado: '', observaciones: ''
  };
  await PSA.DB.saveProyecto(proyecto, true);
  const tableroId = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Arrastre y posiciones' });
  const listas = PSA.Trabajo.getListas(tableroId);
  const [origen, destino] = listas;
  const ids = [];
  for (const titulo of ['A', 'B', 'C', 'D']) {
    ids.push(await PSA.Trabajo.guardarTarjeta({ lista_id: origen.id, titulo }));
  }
  const existentes = [];
  for (const titulo of ['X', 'Y']) {
    existentes.push(await PSA.Trabajo.guardarTarjeta({ lista_id: destino.id, titulo }));
  }
  PSA.Tableros.abrirProyecto(proyecto.id);
  control('abrir', tableroId).click();

  const handle = Array.from(document.querySelectorAll('.work-drag-handle'))
    .find(elemento => elemento.closest('.work-card').dataset.cardId === ids[0]);
  check(handle && handle.draggable && !handle.closest('.work-card').draggable,
    'Solo el control dedicado inicia el arrastre; la tarjeta completa no es arrastrable');
  const moverBoton = document.querySelector('.work-card[data-card-id="' + ids[0] + '"] h4 button');
  moverBoton.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }));
  check(!moverBoton.closest('.work-card').classList.contains('work-dragging'),
    'Los botones internos no inician accidentalmente el arrastre');

  const destinoY = Array.from(document.querySelectorAll('.work-card'))
    .find(elemento => elemento.dataset.cardId === existentes[1]);
  const arrastreD = iniciar(ids[3]);
  const rectY = destinoY.getBoundingClientRect();
  const antesY = { bubbles: true, cancelable: true, dataTransfer: arrastreD.transferencia, clientY: rectY.top + 1 };
  destinoY.dispatchEvent(new DragEvent('dragover', antesY));
  check(Array.from(document.querySelectorAll('.kanban-list[data-inactive="false"]'))
    .every(lista => lista.classList.contains('drop-valid')), 'Las etapas activas indican destinos posibles');
  check(destinoY.classList.contains('drop-before'), 'Se indica visualmente la posición intermedia antes de soltar');
  destinoY.dispatchEvent(new DragEvent('drop', antesY));
  arrastreD.handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  await esperar();
  check(JSON.stringify(tarjetasDe(destino.id).map(t => t.id)) ===
    JSON.stringify([existentes[0], ids[3], existentes[1]]), 'Arrastrar entre etapas inserta en una posición intermedia');
  check(JSON.stringify(tarjetasDe(origen.id).map(t => t.id)) === JSON.stringify(ids.slice(0, 3)),
    'El arrastre entre etapas no mueve tarjetas no seleccionadas');

  const destinoB = Array.from(document.querySelectorAll('.work-card'))
    .find(elemento => elemento.dataset.cardId === ids[1]);
  const arrastreMismo = iniciar(ids[3]);
  const rectB = destinoB.getBoundingClientRect();
  const antesB = { bubbles: true, cancelable: true, dataTransfer: arrastreMismo.transferencia, clientY: rectB.top + 1 };
  destinoB.dispatchEvent(new DragEvent('dragover', antesB));
  destinoB.dispatchEvent(new DragEvent('drop', antesB));
  arrastreMismo.handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  await esperar();
  check(JSON.stringify(tarjetasDe(origen.id).map(t => t.id)) ===
    JSON.stringify([ids[0], ids[3], ids[1], ids[2]]), 'Arrastrar dentro de la etapa reordena antes de una tarjeta');

  const estadoAntesExtremos = tarjetasDe(origen.id).map(t => t.id);
  soltar(ids[0], '.kanban-list[data-list-id="' + origen.id + '"] .work-cards');
  await esperar();
  check(JSON.stringify(tarjetasDe(origen.id).map(t => t.id)) ===
    JSON.stringify([ids[3], ids[1], ids[2], ids[0]]), 'Arrastrar la primera tarjeta al final cambia el orden');
  check(estadoAntesExtremos.length === 4, 'La lista conserva sus cuatro tarjetas durante el reordenamiento');

  const segundaListaTablero = await PSA.Trabajo.guardarTablero({
    proyecto_id: proyecto.id, nombre: 'Otro tablero para validar destino'
  });
  const listaAjena = PSA.Trabajo.getListas(segundaListaTablero)[0];
  const listaFalsa = document.createElement('section');
  listaFalsa.className = 'kanban-list';
  listaFalsa.dataset.listId = listaAjena.id;
  listaFalsa.dataset.inactive = 'false';
  listaFalsa.innerHTML = '<div class="work-cards"></div>';
  $('#tablero-columnas').append(listaFalsa);
  const antesIntertablero = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  soltar(ids[2], '.kanban-list[data-list-id="' + listaAjena.id + '"] .work-cards');
  await esperar();
  check($('#tableros-error').textContent.includes('tablero actual') &&
    JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) ===
    JSON.stringify(antesIntertablero), 'Rechaza una etapa de otro tablero sin modificar datos');
  listaFalsa.remove();

  const antesCancelar = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  const cancelado = iniciar(ids[2]);
  cancelado.handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  check(JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) ===
    JSON.stringify(antesCancelar) && $('#tablero-arrastre-estado').textContent.includes('cancelado'),
  'Cancelar el arrastre no modifica la base y restaura el estado visual');

  for (const id of [ids[1], ids[2]]) {
    const checkbox = Array.from(document.querySelectorAll('.tarjeta-seleccion'))
      .find(elemento => elemento.dataset.id === id);
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const arrastreSeleccionada = iniciar(ids[1]);
  check($('#tablero-arrastre-estado').textContent.includes('solo se arrastrará esta tarjeta'),
    'La selección múltiple advierte que el arrastre afectará solo a una tarjeta');
  const cardsDestino = $('.kanban-list[data-list-id="' + destino.id + '"] .work-cards');
  const rectDestino = cardsDestino.getBoundingClientRect();
  const finDestino = { bubbles: true, cancelable: true, dataTransfer: arrastreSeleccionada.transferencia,
    clientY: rectDestino.bottom + 50 };
  cardsDestino.dispatchEvent(new DragEvent('dragover', finDestino));
  cardsDestino.dispatchEvent(new DragEvent('drop', finDestino));
  arrastreSeleccionada.handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  await esperar();
  check(tarjetasDe(destino.id).some(t => t.id === ids[1]) && tarjetasDe(origen.id).some(t => t.id === ids[2]),
    'Con varias seleccionadas, el arrastre mueve solo su tarjeta y deja las demás en origen');
  check($('#tablero-seleccion-cantidad').textContent === '1 tarjeta seleccionada',
    'La selección ajena al arrastre permanece seleccionada');

  const file = window.__archivoPruebaTableros;
  const antesFallo = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  file.falloCierre = true;
  soltar(ids[0], '.kanban-list[data-list-id="' + destino.id + '"] .work-cards');
  await esperar();
  check($('#tableros-error').textContent.includes('cerrar') &&
    JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) ===
    JSON.stringify(antesFallo) &&
    $('.kanban-list[data-list-id="' + origen.id + '"] .work-card[data-card-id="' + ids[0] + '"]'),
  'Un fallo de persistencia no deja movimientos parciales y conserva la tarjeta en pantalla');
  file.falloCierre = false;
  soltar(ids[0], '.kanban-list[data-list-id="' + destino.id + '"] .work-cards');
  await esperar();
  check(tarjetasDe(destino.id).some(t => t.id === ids[0]), 'Reintentar tras el fallo guarda el movimiento');
  const sinDuplicados = PSA.Trabajo.getTarjetas().map(t => t.id);
  check(new Set(sinDuplicados).size === sinDuplicados.length, 'El tablero no contiene tarjetas duplicadas');
  const posicionesValidas = listas.every(lista => {
    const posiciones = tarjetasDe(lista.id).map(t => t.posicion);
    return new Set(posiciones).size === posiciones.length;
  });
  check(posicionesValidas, 'Las posiciones activas quedan únicas dentro de cada etapa');

  const ubicaciones = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  return {
    resultados, proyectoId: proyecto.id, tableroId, ordenListas: listas.map(l => l.id),
    ubicaciones, archivo: Array.from(file.datos)
  };
};

window.probarAutoScrollKanban = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  const proyecto = {
    id: PSA.genId(), nombre: 'Auto-scroll aislado', responsable: 'Prueba', division: '',
    inicio: '2026-11-12', meta: '', fin: '', estado: 'En curso', avance: 0,
    implementacion: 'No iniciado', cumplimiento: 'En curso (pendiente de evaluar)',
    objetivo: '', resultado: '', observaciones: ''
  };
  await PSA.DB.saveProyecto(proyecto, true);
  const tableroId = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Auto-scroll' });
  const lista = PSA.Trabajo.getListas(tableroId)[0];
  const tarjetaId = await PSA.Trabajo.guardarTarjeta({ lista_id: lista.id, titulo: 'Arrastre de prueba' });
  PSA.Tableros.abrirProyecto(proyecto.id);
  document.querySelector(`[data-accion="abrir"][data-id="${tableroId}"]`).click();
  PSA.cambiarTab('v-tableros', 'v-tableros');
  const handle = document.querySelector(`[data-card-id="${tarjetaId}"] .work-drag-handle`);
  const rafOriginal = window.requestAnimationFrame;
  const cancelarOriginal = window.cancelAnimationFrame;
  const alturaOriginal = document.body.style.minHeight;
  const posicionOriginal = window.scrollY;
  const kanban = document.querySelector('#tablero-columnas');
  const estiloKanbanOriginal = kanban.style.cssText;
  const horizontalOriginal = kanban.scrollLeft;
  const cuadros = new Map();
  let siguienteCuadro = 0;
  let tiempo = 0;
  const contenedor = document.createElement('div');
  contenedor.style.cssText = 'position:fixed;bottom:0;left:0;width:200px;height:160px;overflow-y:auto;z-index:20000';
  const contenido = document.createElement('div');
  contenido.style.height = '1000px';
  contenedor.append(contenido);
  document.body.append(contenedor);
  const iniciar = () => handle.dispatchEvent(new DragEvent('dragstart', {
    bubbles: true, cancelable: true, dataTransfer: new DataTransfer()
  }));
  const borde = (y, elemento = document.body, x = 100) => elemento.dispatchEvent(new DragEvent('dragover', {
    bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: new DataTransfer()
  }));
  const avanzar = () => {
    check(cuadros.size === 1, 'Auto-scroll: existe un único ciclo de animación');
    const [id, callback] = cuadros.entries().next().value;
    cuadros.delete(id);
    tiempo += 16;
    callback(tiempo);
  };
  const estadoAntes = JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]));
  try {
    document.body.style.minHeight = (window.innerHeight + 3000) + 'px';
    window.requestAnimationFrame = callback => { cuadros.set(++siguienteCuadro, callback); return siguienteCuadro; };
    window.cancelAnimationFrame = id => cuadros.delete(id);
    window.scrollTo({ top: 500, behavior: 'instant' });
    iniciar();
    borde(window.innerHeight - 60);
    const antesLejos = window.scrollY;
    avanzar();
    const pasoLejos = window.scrollY - antesLejos;
    borde(window.innerHeight - 2);
    borde(window.innerHeight - 2, document);
    const antesCerca = window.scrollY;
    avanzar();
    const pasoCerca = window.scrollY - antesCerca;
    check(pasoLejos > 0 && pasoCerca > pasoLejos && pasoCerca <= 20,
      'Auto-scroll: baja progresivamente y limita el desplazamiento por cuadro');
    const antesContinuar = window.scrollY;
    avanzar();
    check(window.scrollY > antesContinuar, 'Auto-scroll: continúa sin nuevos dragover');
    borde(window.innerHeight / 2);
    check(cuadros.size === 0, 'Auto-scroll: se detiene inmediatamente al alejarse del borde');
    borde(2);
    const antesSubir = window.scrollY;
    avanzar();
    check(window.scrollY < antesSubir, 'Auto-scroll: el borde superior desplaza la página hacia arriba');
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }));
    check(cuadros.size === 0, 'Auto-scroll: drop fuera del Kanban cancela el cuadro pendiente');
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    iniciar();
    borde(2);
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    check(cuadros.size === 0, 'Auto-scroll: dragend cancela el ciclo');
    iniciar();
    borde(window.innerHeight - 2);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    borde(window.innerHeight - 2);
    check(cuadros.size === 0, 'Auto-scroll: Escape cancela el arrastre y no permite reiniciar el ciclo');
    iniciar();
    contenedor.scrollTop = 200;
    const paginaAntes = window.scrollY;
    borde(window.innerHeight - 2, contenido);
    avanzar();
    check(contenedor.scrollTop > 200 && window.scrollY === paginaAntes,
      'Auto-scroll: prioriza el contenedor vertical antes que la página');
    contenedor.scrollTop = contenedor.scrollHeight - contenedor.clientHeight;
    borde(window.innerHeight - 2, contenido);
    avanzar();
    check(window.scrollY > paginaAntes, 'Auto-scroll: continúa en la página cuando el contenedor alcanza su límite');
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    check(JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) === estadoAntes,
      'Auto-scroll: desplazarse o cancelar no modifica posiciones ni relaciones');
    contenedor.remove();
    kanban.style.cssText = 'position:fixed;top:0;left:20px;width:' + Math.min(320, window.innerWidth - 40) +
      'px;height:100vh;z-index:20000';
    const rectangulo = kanban.getBoundingClientRect();
    const derecha = rectangulo.right - 2;
    const izquierda = rectangulo.left + 2;
    const centro = rectangulo.left + rectangulo.width / 2;
    const medio = window.innerHeight / 2;
    const visibles = () => Array.from(kanban.querySelectorAll('.kanban-list')).filter(etapa => {
      const rect = etapa.getBoundingClientRect();
      return rect.right > rectangulo.left && rect.left < rectangulo.right;
    }).map(etapa => etapa.dataset.listId);
    kanban.scrollLeft = 0;
    iniciar();
    borde(medio, kanban, izquierda);
    check(cuadros.size === 0, 'Auto-scroll horizontal: no desplaza más allá del extremo izquierdo');
    const etapasIniciales = visibles();
    borde(medio, kanban, rectangulo.right - 60);
    avanzar();
    const horizontalLejos = kanban.scrollLeft;
    borde(medio, kanban, derecha);
    const antesHorizontalCerca = kanban.scrollLeft;
    avanzar();
    const horizontalCerca = kanban.scrollLeft - antesHorizontalCerca;
    check(horizontalLejos > 0 && horizontalCerca > horizontalLejos && horizontalCerca <= 20,
      'Auto-scroll horizontal: aumenta progresivamente la velocidad hacia la derecha');
    const paginaHorizontal = window.scrollY;
    for (let indice = 0; indice < 40; indice++) avanzar();
    check(visibles().some(id => !etapasIniciales.includes(id)) && window.scrollY === paginaHorizontal,
      'Auto-scroll horizontal: revela etapas siguientes sin desplazar verticalmente');
    borde(medio, kanban, centro);
    check(cuadros.size === 0, 'Auto-scroll horizontal: el centro detiene el ciclo');
    const antesIzquierda = kanban.scrollLeft;
    borde(medio, kanban, izquierda);
    avanzar();
    check(kanban.scrollLeft < antesIzquierda, 'Auto-scroll horizontal: el borde izquierdo revela etapas anteriores');
    borde(medio, kanban, centro);
    window.scrollTo({ top: 500, behavior: 'instant' });
    kanban.scrollLeft = 200;
    borde(window.innerHeight - 2, kanban, derecha);
    avanzar();
    check(window.scrollY > 500 && kanban.scrollLeft > 200,
      'Auto-scroll diagonal: abajo y derecha se desplazan simultáneamente en un único cuadro');
    borde(medio, kanban, centro);
    window.scrollTo({ top: 500, behavior: 'instant' });
    kanban.scrollLeft = 200;
    borde(2, kanban, izquierda);
    avanzar();
    check(window.scrollY < 500 && kanban.scrollLeft < 200,
      'Auto-scroll diagonal: arriba e izquierda se desplazan simultáneamente');
    borde(medio, kanban, centro);
    const maximoHorizontal = kanban.scrollWidth - kanban.clientWidth;
    kanban.scrollLeft = maximoHorizontal - 2;
    borde(medio, kanban, derecha);
    avanzar();
    borde(medio, kanban, derecha);
    check(kanban.scrollLeft === maximoHorizontal && cuadros.size === 0,
      'Auto-scroll horizontal: respeta el extremo derecho y detiene el ciclo');
    kanban.scrollLeft = 2;
    borde(medio, kanban, izquierda);
    avanzar();
    borde(medio, kanban, izquierda);
    check(kanban.scrollLeft === 0 && cuadros.size === 0,
      'Auto-scroll horizontal: respeta el extremo izquierdo y detiene el ciclo');
    borde(medio, kanban, derecha);
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }));
    check(cuadros.size === 0, 'Auto-scroll horizontal: soltar cancela inmediatamente el cuadro pendiente');
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    iniciar();
    borde(medio, kanban, derecha);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    borde(medio, kanban, derecha);
    check(cuadros.size === 0, 'Auto-scroll horizontal: Escape cancela ambos ejes y no los reinicia');
    iniciar();
    borde(medio, kanban, derecha);
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    check(cuadros.size === 0, 'Auto-scroll horizontal: dragend detiene el ciclo');
    check(JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) === estadoAntes,
      'Auto-scroll en cuatro sentidos: no modifica tarjetas hasta la soltada');
    iniciar();
    borde(medio, kanban, derecha);
    for (let indice = 0; indice < 200 && cuadros.size; indice++) avanzar();
    const etapaDestino = PSA.Trabajo.getListas(tableroId).at(-1);
    check(visibles().includes(etapaDestino.id), 'Auto-scroll horizontal: alcanza la última etapa fuera de la vista inicial');
    const destino = kanban.querySelector(`[data-list-id="${etapaDestino.id}"] .work-cards`);
    destino.dispatchEvent(new DragEvent('drop', {
      bubbles: true, cancelable: true, clientX: derecha, clientY: medio, dataTransfer: new DataTransfer()
    }));
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    for (let indice = 0; indice < 1000 && PSA.DB.ocupado; indice++) await Promise.resolve();
    await Promise.resolve();
    check(PSA.Trabajo.getTarjetas().find(t => t.id === tarjetaId).lista_id === etapaDestino.id && cuadros.size === 0,
      'Auto-scroll horizontal: permite mover la tarjeta a una etapa alcanzada tras desplazarse');
  } finally {
    handle.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    window.requestAnimationFrame = rafOriginal;
    window.cancelAnimationFrame = cancelarOriginal;
    contenedor.remove();
    kanban.style.cssText = estiloKanbanOriginal;
    kanban.scrollLeft = horizontalOriginal;
    document.body.style.minHeight = alturaOriginal;
    window.scrollTo({ top: posicionOriginal, behavior: 'instant' });
  }
  return { resultados };
};

window.verificarReaperturaArrastre = function (anterior) {
  const actuales = PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]);
  if (JSON.stringify(actuales) !== JSON.stringify(anterior.ubicaciones)) {
    throw new Error('Las posiciones del arrastre no persistieron al reabrir.');
  }
  if (JSON.stringify(PSA.Trabajo.getListas(anterior.tableroId).map(l => l.id)) !==
      JSON.stringify(anterior.ordenListas)) {
    throw new Error('El orden de listas cambió al reabrir el tablero.');
  }
  PSA.Tableros.abrirProyecto(anterior.proyectoId);
  document.querySelector('[data-accion="abrir"][data-id="' + anterior.tableroId + '"]').click();
  return 'Posiciones y orden de tarjetas persistidos al reabrir';
};

window.probarFichaCalendario = async function () {
  const resultados = [];
  const check = (valor, nombre) => { if (!valor) throw new Error(nombre); resultados.push(nombre); };
  await prepararPruebaTableros();
  const fecha = new Date();
  const hoy = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
  await PSA.DB.saveProyecto({ id: 'ficha-calendario', nombre: 'Ficha calendario', responsable: 'Prueba',
    division: '', inicio: hoy, meta: '', fin: '', estado: 'En curso', avance: 0, implementacion: 'No iniciado',
    cumplimiento: 'En curso (pendiente de evaluar)', objetivo: '', resultado: '', observaciones: '' }, true);
  const tablero = await PSA.Trabajo.guardarTablero({ proyecto_id: 'ficha-calendario', nombre: 'Tablero informativo' });
  const lista = PSA.Trabajo.getListas(tablero)[0];
  const responsable = await PSA.Trabajo.guardarResponsable({ nombre: 'Responsable de ficha' });
  const titulo = 'Título completo <seguro> ' + 'muy extenso '.repeat(20);
  const tarjeta = await PSA.Trabajo.guardarTarjeta({ lista_id: lista.id, titulo: titulo.slice(0, 190),
    descripcion: 'Descripción completa <script>no ejecutar</script>\n' + 'Detalle '.repeat(1000),
    responsables: [responsable], inicio: hoy, vencimiento: hoy });
  const otra = await PSA.Trabajo.guardarTarjeta({ lista_id: lista.id, titulo: 'Otra tarjeta independiente', vencimiento: hoy });
  for (let indice = 0; indice < 3; indice++) await PSA.Trabajo.guardarTarjeta({
    lista_id: lista.id, titulo: 'Adicional ' + indice, vencimiento: hoy });
  PSA.renderTodo(); PSA.cambiarTab('v-calendario', 'v-calendario');
  const ficha = document.getElementById('calendario-ficha');
  const boton = id => document.querySelector(`.calendar-open-card[data-card-id="${id}"]`);
  const abrir = id => boton(id).click();
  const posiciones = () => Array.from(document.querySelectorAll('#calendario-contenido .calendar-open-card'))
    .map(control => [control.dataset.cardId, control.closest('.calendar-day')?.querySelector('time')?.getAttribute('datetime')]);
  const antes = JSON.stringify(posiciones());
  const datosAntes = JSON.stringify(PSA.Trabajo.getTarjetas());
  check(document.querySelectorAll('.calendar-open-card[data-card-id="' + tarjeta + '"]').length === 1 &&
    posiciones().every(([, valor]) => valor === hoy), 'Ficha: las tarjetas conservan su fecha y no duplican inicio/vencimiento');
  check(document.querySelector('.calendar-more').querySelectorAll('.calendar-open-card').length === 2,
    'Ficha: tres eventos visibles y restantes agrupados como antes');
  document.querySelector('.calendar-more').open = true;
  check(Array.from(document.querySelectorAll('#calendario-contenido .calendar-event')).every(evento =>
    evento.querySelectorAll('button').length === 2 && !evento.querySelector('p, .work-badge') &&
    evento.querySelector('.calendar-history svg') && evento.querySelector('.calendar-history').title === 'Ver historial'),
  'Ficha: los eventos muestran solo título e icono accesible');
  const originalEditor = PSA.Tableros.abrirTarjeta;
  const originalHistorial = PSA.Actividad.mostrarTarjeta;
  const originalTimer = window.setTimeout;
  const originalListener = document.addEventListener;
  let ediciones = 0;
  let historiales = 0;
  let timers = 0;
  let listeners = 0;
  PSA.Tableros.abrirTarjeta = () => { ediciones++; };
  PSA.Actividad.mostrarTarjeta = id => { historiales++; originalHistorial(id); };
  window.setTimeout = (...argumentos) => { timers++; return originalTimer(...argumentos); };
  try {
    abrir(tarjeta);
    check(!ficha.hidden && !document.getElementById('trabajo-dialog').open && ediciones === 0,
      'Ficha: el título abre información, nunca el editor ni un modal de creación');
    check(boton(tarjeta).getAttribute('aria-expanded') === 'true' && document.activeElement === ficha,
      'Ficha: apertura accesible con foco y aria-expanded');
    check(ficha.querySelector('h3').textContent === titulo.slice(0, 190) &&
      ficha.textContent.includes('Descripción completa <script>') && ficha.textContent.includes('Responsable de ficha') &&
      ficha.textContent.includes('Tablero informativo') && ficha.textContent.includes(lista.nombre) &&
      !ficha.querySelector('form, input, textarea, select, script'),
    'Ficha: muestra datos completos y escapados de la tarjeta, en solo lectura');
    ficha.querySelector('dd').click();
    await Promise.resolve();
    check(!ficha.hidden && timers === 0, 'Ficha: clic interno permanece abierto sin temporizadores de cierre');
    abrir(otra);
    check(ficha.dataset.cardId === otra && ficha.querySelector('h3').textContent === 'Otra tarjeta independiente' &&
      !ficha.textContent.includes('Responsable de ficha') && !ficha.textContent.includes('Descripción completa'),
    'Ficha: otro título actualiza la ficha sin mezclar datos ni mostrar campos vacíos');
    check(boton(tarjeta).getAttribute('aria-expanded') === 'false' &&
      document.querySelectorAll('#calendario-ficha').length === 1, 'Ficha: reutiliza un único componente y desactiva el título anterior');
    ficha.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    check(ficha.hidden && boton(otra).getAttribute('aria-expanded') === 'false' && document.activeElement === boton(otra),
      'Ficha: Escape cierra y devuelve el foco al título');
    abrir(tarjeta); document.body.click();
    check(ficha.hidden, 'Ficha: clic exterior cierra');
    abrir(tarjeta);
    const modal = document.createElement('dialog'); document.body.append(modal); modal.showModal();
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    check(!ficha.hidden, 'Ficha: Escape respeta otro diálogo abierto');
    modal.close(); modal.remove();
    document.querySelector(`.calendar-history[data-card-id="${otra}"]`).click();
    check(ficha.hidden && historiales === 1 && document.getElementById('v-actividad').classList.contains('active') &&
      document.getElementById('actividad-contexto').textContent.includes('Otra tarjeta independiente'),
    'Ficha: icono abre exclusivamente el historial de la tarjeta indicada');
    PSA.cambiarTab('v-calendario', 'v-calendario');
    document.addEventListener = function (...argumentos) { listeners++; return originalListener.apply(this, argumentos); };
    for (let indice = 0; indice < 5; indice++) { PSA.Calendario.render(); abrir(tarjeta); document.body.click(); }
    check(listeners === 0 && historiales === 1, 'Ficha: renders y aperturas no acumulan listeners');
    check(JSON.stringify(posiciones()) === antes && JSON.stringify(PSA.Trabajo.getTarjetas()) === datosAntes,
      'Ficha: consultar y cerrar no altera fechas, posiciones ni datos');
    abrir(tarjeta); PSA.Calendario.render();
    check(!ficha.hidden && ficha.dataset.cardId === tarjeta, 'Ficha: rerender conserva la selección disponible');
    PSA.cambiarTab('v-proyectos', 'v-proyectos'); await Promise.resolve();
    check(ficha.hidden, 'Ficha: abandonar Calendario limpia la selección');
  } finally {
    document.addEventListener = originalListener;
    window.setTimeout = originalTimer;
    PSA.Tableros.abrirTarjeta = originalEditor;
    PSA.Actividad.mostrarTarjeta = originalHistorial;
    document.getElementById('calendario-ficha-cerrar').click();
  }
  return { resultados, tarjetaId: tarjeta, otraId: otra };
};

window.probarFase6Seguimiento = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const fecha = dias => {
    const [anio, mes, dia] = PSA.fechaActualBuenosAires().split('-').map(Number);
    return new Date(Date.UTC(anio, mes - 1, dia + dias, 12)).toISOString().slice(0, 10);
  };
  await window.prepararPruebaTableros();
  const proyecto = {
    ...PSA.DB.getProyectos()[0],
    id: 'fase6-proyecto', nombre: 'Proyecto fase 6', responsable: 'Responsable local',
    division: 'Prueba', inicio: fecha(0), meta: '', fin: '', estado: 'En curso',
    avance: 0, implementacion: 'No iniciado', cumplimiento: 'En curso (pendiente de evaluar)',
    objetivo: '', resultado: '', observaciones: ''
  };
  await PSA.DB.saveProyecto(proyecto, true);
  const tablero = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Calendario fase 6' });
  const listas = PSA.Trabajo.getListas(tablero);
  const hoy = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Vence hoy', inicio: fecha(0), vencimiento: fecha(0)
  });
  const pronto = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Vence en dos días', vencimiento: fecha(2)
  });
  const atrasada = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Ya venció', vencimiento: fecha(-1)
  });
  await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Vencida y completada', vencimiento: fecha(-1), completada: 1
  });
  const sinFecha = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Sin fechas'
  });
  PSA.renderTodo();

  PSA.cambiarTab('v-calendario', 'v-calendario');
  check(document.querySelectorAll('#calendario-contenido .calendar-open-card').length >= 3 &&
    !document.querySelector('#calendario-contenido .calendar-open-card[data-card-id="' + sinFecha + '"]'),
  'La vista mensual incluye tareas fechadas y excluye las que no tienen fecha');
  check(!document.querySelector('#calendario-contenido [role="grid"]') &&
    document.querySelector('#calendario-contenido .calendar-grid[role="group"][aria-label]') &&
    Array.from(document.querySelectorAll('#calendario-contenido .calendar-day'))
      .every(dia => dia.getAttribute('role') === 'group' && dia.getAttribute('aria-label')),
  'El calendario expone grupos y nombres accesibles sin declarar una grilla ARIA incompleta');
  check(document.querySelectorAll('.calendar-open-card[data-card-id="' + hoy + '"]').length === 1,
    'Una tarjeta con inicio y vencimiento en el mismo día se muestra una sola vez');
  check(document.querySelector('#calendario-contenido').textContent.includes('Ya venció') &&
    document.querySelector('.calendar-event-overdue .calendar-open-card[data-card-id="' + atrasada + '"]') &&
    document.querySelector('.calendar-open-card[data-card-id="' + pronto + '"]'),
  'El calendario distingue tareas atrasadas y vencimientos próximos');

  const periodoMes = document.querySelector('#calendario-periodo').textContent;
  const anterior = document.querySelector('#calendario-anterior');
  const siguiente = document.querySelector('#calendario-siguiente');
  check(anterior.textContent.trim() === '<' && anterior.getAttribute('aria-label') === 'Periodo anterior' &&
    anterior.tagName === 'BUTTON' && anterior.type === 'button' && anterior.tabIndex >= 0 &&
    siguiente.textContent.trim() === '>' && siguiente.getAttribute('aria-label') === 'Periodo siguiente' &&
    siguiente.tagName === 'BUTTON' && siguiente.type === 'button' && siguiente.tabIndex >= 0,
  'La navegación del calendario muestra flechas en botones accesibles y enfocables');
  const temaOriginal = document.documentElement.dataset.theme || 'light';
  document.documentElement.dataset.theme = 'light';
  await new Promise(resolve => setTimeout(resolve, 200));
  const estiloClaro = getComputedStyle(anterior);
  const fondoClaro = estiloClaro.backgroundColor;
  const textoClaro = estiloClaro.color;
  document.documentElement.dataset.theme = 'dark';
  await new Promise(resolve => setTimeout(resolve, 200));
  const estiloOscuro = getComputedStyle(anterior);
  check(estiloOscuro.backgroundColor !== fondoClaro && estiloOscuro.color !== textoClaro,
    'Las flechas conservan estilos adaptados a los temas claro y oscuro');
  document.documentElement.dataset.theme = temaOriginal;
  anterior.focus();
  check(document.activeElement === anterior, 'La flecha anterior recibe foco de teclado');
  anterior.click();
  check(document.querySelector('#calendario-periodo').textContent !== periodoMes, 'Navegar al período calendario anterior');
  siguiente.click();
  check(document.querySelector('#calendario-periodo').textContent === periodoMes, 'Navegar al período calendario siguiente');
  document.querySelector('#calendario-vista').value = 'semana';
  document.querySelector('#calendario-vista').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#calendario-contenido .calendar-day').length === 7, 'La vista semanal presenta siete días');
  document.querySelector('#calendario-vista').value = 'agenda';
  document.querySelector('#calendario-vista').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelector('#calendario-contenido').textContent.includes('Vence hoy'), 'La agenda agrupa tareas por fecha');
  document.querySelector('#calendario-hoy').click();

  document.querySelector('#calendario-vista').value = 'mes';
  document.querySelector('#calendario-vista').dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('.calendar-open-card[data-card-id="' + hoy + '"]').click();
  check(!document.querySelector('#calendario-ficha').hidden && !document.querySelector('#trabajo-dialog').open &&
    document.querySelector('#calendario-ficha-titulo').textContent === 'Vence hoy',
  'Seleccionar una tarea del calendario abre la ficha informativa sin editor');
  document.querySelector('#calendario-ficha-cerrar').click();
  document.querySelector('.calendar-history[data-card-id="' + hoy + '"]').click();
  check(document.querySelector('#v-actividad').classList.contains('active') &&
    document.querySelector('#actividad-lista').textContent.includes('Vence hoy'),
  'El calendario abre el historial asociado a la tarjeta');

  PSA.Tableros.abrirProyecto(proyecto.id);
  document.querySelector('[data-accion="abrir"][data-id="' + tablero + '"]').click();
  const periodo = document.querySelector('#filtro-tarjetas-plazo');
  periodo.value = 'vencidas';
  periodo.dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 1 &&
    document.querySelector('#tablero-columnas .work-card').dataset.cardId === atrasada,
  'El filtro temporal de vencidas excluye las tareas completadas y sin fecha');
  periodo.value = 'proximos7';
  periodo.dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 2,
    'El filtro de próximos siete días incluye hoy y el vencimiento próximo');
  periodo.value = 'hoy';
  periodo.dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 1 &&
    document.querySelector('#tablero-columnas .work-card').dataset.cardId === hoy,
  'El filtro de vencimientos de hoy identifica la fecha local actual');
  periodo.value = 'con';
  periodo.dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 4,
    'El filtro con vencimiento incluye fechas pasadas, presentes y futuras');
  periodo.value = 'intervalo';
  periodo.dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('#filtro-fechas-desde').value = fecha(0);
  document.querySelector('#filtro-fechas-desde').dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('#filtro-fechas-hasta').value = fecha(2);
  document.querySelector('#filtro-fechas-hasta').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 2,
    'El filtro de intervalo incluye ambos límites y descarta tareas fuera del rango');
  document.querySelector('#filtro-fechas-desde').value = fecha(2);
  document.querySelector('#filtro-fechas-desde').dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('#filtro-fechas-hasta').value = fecha(0);
  document.querySelector('#filtro-fechas-hasta').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 0 &&
    document.querySelector('#tablero-filtros-estado').textContent.includes('posterior'),
  'El intervalo con límites invertidos informa el error sin alterar tarjetas');
  periodo.value = 'sin';
  periodo.dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 1 &&
    document.querySelector('#tablero-columnas .work-card').dataset.cardId === sinFecha,
  'El filtro temporal identifica tarjetas sin vencimiento');
  document.querySelector('#filtro-tarjetas-texto').value = 'Vence';
  document.querySelector('#filtro-tarjetas-texto').dispatchEvent(new Event('input', { bubbles: true }));
  check(document.querySelectorAll('#tablero-columnas .work-card').length === 0,
    'La búsqueda se combina con filtros temporales');
  const ordenAntes = JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]));
  check(!document.querySelector('.work-drag-handle') &&
    JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) === ordenAntes,
  'Los filtros temporales deshabilitan arrastre y no modifican el orden persistido');
  document.querySelector('[data-accion="limpiar-filtros-tarjetas"]').click();

  PSA.Actividad.mostrarTablero(tablero);
  check(document.querySelector('#actividad-lista').textContent.includes('Vence en dos días') &&
    document.querySelector('#actividad-lista').textContent.includes('Se creó la tarjeta'),
  'El historial del tablero contiene eventos persistidos con título y descripción');
  const noOpCount = PSA.Trabajo.getActividad({ tarjetaId: hoy }).length;
  const fila = PSA.Trabajo.getTarjetas().find(t => t.id === hoy);
  await PSA.Trabajo.guardarTarjeta({
    id: fila.id, lista_id: fila.lista_id, titulo: fila.titulo, descripcion: fila.descripcion,
    inicio: fila.inicio, vencimiento: fila.vencimiento, prioridad: fila.prioridad,
    observaciones: fila.observaciones, completada: fila.completada,
    responsables: fila.responsables.map(r => r.id), etiquetas: fila.etiquetas.map(e => e.id)
  });
  check(PSA.Trabajo.getActividad({ tarjetaId: hoy }).length === noOpCount,
    'Guardar valores idénticos no agrega eventos al historial');
  await PSA.Trabajo.guardarTarjeta({
    id: pronto, lista_id: listas[0].id, titulo: 'Fecha modificada', vencimiento: fecha(3)
  });
  PSA.Calendario.render();
  check(document.querySelector('#calendario-contenido').textContent.includes('Fecha modificada'),
    'El calendario refleja la tarjeta confirmada tras editar su fecha');
  check(PSA.Trabajo.getActividad({ tarjetaId: pronto }).some(e => e.tipo === 'vencimiento_cambiado'),
    'El cambio de vencimiento queda registrado en el historial de tarjeta');
  await PSA.DB.transaccion(tx => {
    for (let indice = 0; indice < 205; indice++) {
      tx.run(`INSERT INTO actividad (tablero_id,tarjeta_id,tarjeta_titulo,tipo,detalle)
        VALUES (?,?,?,?,?)`, [tablero, hoy, 'Vence hoy', 'prueba', 'Evento de paginación ' + indice]);
    }
  });
  PSA.Actividad.mostrarTablero(tablero);
  check(document.querySelectorAll('#actividad-lista > li').length === 100 &&
    !document.querySelector('#actividad-mas').classList.contains('hidden'),
  'El historial carga solo la primera página de cien eventos');
  document.querySelector('#actividad-mas').click();
  check(document.querySelectorAll('#actividad-lista > li').length === 200,
    'El control incremental carga la página siguiente sin cargar todo el historial');

  return { resultados };
};

window.probarReporteSemanalYZonaHoraria = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  document.getElementById('p-nombre').value = 'Proyecto de reporte';
  document.getElementById('p-responsable').value = 'Responsable sintético';
  document.getElementById('p-inicio').value = PSA.fechaActualBuenosAires();
  await PSA.Proyectos.guardarProyecto();
  const proyecto = PSA.DB.getProyectos()[0];
  const tablero = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Tablero semanal' });
  const lista = PSA.Trabajo.getListas(tablero).find(item => !item.archivado);
  const responsable = await PSA.Trabajo.guardarResponsable({ nombre: 'Oficial de prueba' });
  const etiqueta = await PSA.Trabajo.guardarEtiqueta({ nombre: 'Etiqueta sintética', color: '#336699' });
  const tarjeta = await PSA.Trabajo.guardarTarjeta({
    lista_id: lista.id, titulo: 'Tarjeta <img src=x onerror=alert(1)>',
    descripcion: 'Descripción de prueba', inicio: PSA.fechaActualBuenosAires(),
    vencimiento: PSA.fechaActualBuenosAires(), responsables: [responsable], etiquetas: [etiqueta]
  });
  const sinActividad = await PSA.Trabajo.guardarTarjeta({ lista_id: lista.id, titulo: 'Tarjeta sin actividad' });
  const listaArchivadas = await PSA.Trabajo.guardarLista({
    tablero_id: tablero, nombre: 'Archivadas', categoria: 'pendiente'
  });
  const tarjetaEnListaArchivadas = await PSA.Trabajo.guardarTarjeta({
    lista_id: listaArchivadas, titulo: 'Tarjeta activa en lista Archivadas'
  });
  const tarjetaArchivada = await PSA.Trabajo.guardarTarjeta({
    lista_id: lista.id, titulo: 'NO INCLUIR TARJETA ARCHIVADA',
    descripcion: 'NO INCLUIR DESCRIPCIÓN ARCHIVADA'
  });
  await PSA.Trabajo.archivar('tarjeta', tarjetaArchivada, true);
  const otroTablero = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Otro tablero' });
  const otraLista = PSA.Trabajo.getListas(otroTablero).find(item => !item.archivado);
  const otraTarjeta = await PSA.Trabajo.guardarTarjeta({
    lista_id: otraLista.id, titulo: 'NO INCLUIR TABLERO'
  });
  await PSA.Trabajo.guardarSeguimiento({
    tarjeta_id: tarjeta, fecha: PSA.fechaActualBuenosAires(), tipo: 'Novedad',
    descripcion: 'Seguimiento sintético relevante', estado: 'En curso', vencimiento: ''
  });
  const hoy = new Date(`${PSA.fechaActualBuenosAires()}T12:00:00Z`);
  const desplazamiento = (hoy.getUTCDay() + 6) % 7;
  const lunes = new Date(hoy);
  lunes.setUTCDate(lunes.getUTCDate() - desplazamiento);
  const desde = lunes.toISOString().slice(0, 10);
  const domingo = new Date(lunes);
  domingo.setUTCDate(domingo.getUTCDate() + 6);
  const hasta = domingo.toISOString().slice(0, 10);
  const diaSiguienteUTC = new Date(`${desde}T12:00:00Z`);
  diaSiguienteUTC.setUTCDate(diaSiguienteUTC.getUTCDate() + 1);
  const diaSiguiente = diaSiguienteUTC.toISOString().slice(0, 10);

  await PSA.DB.transaccion(tx => {
    tx.run('DELETE FROM actividad WHERE tarjeta_id=?', [sinActividad]);
    tx.run(`INSERT INTO actividad
      (proyecto_id,tablero_id,tarjeta_id,tarjeta_titulo,tipo,detalle,actor,created_at)
      VALUES (?,?,?,?,?,?,?,?)`,
    [proyecto.id, tablero, tarjeta, 'Tarjeta sintética', 'nota_limite',
      'MARCA_LIMITE_EXCLUIDA', 'Prueba', `${desde}T02:59:59.000Z`]);
    tx.run(`INSERT INTO actividad
      (proyecto_id,tablero_id,tarjeta_id,tarjeta_titulo,tipo,detalle,actor,created_at)
      VALUES (?,?,?,?,?,?,?,?)`,
    [proyecto.id, tablero, tarjeta, 'Tarjeta sintética', 'nota_limite',
      'MARCA_LIMITE_INCLUIDA', 'Prueba', `${desde}T03:00:00.000Z`]);
    tx.run(`INSERT INTO actividad
      (proyecto_id,tablero_id,tarjeta_id,tarjeta_titulo,tipo,detalle,actor,created_at)
      VALUES (?,?,?,?,?,?,?,?)`,
    [proyecto.id, tablero, tarjetaArchivada, 'NO INCLUIR TARJETA ARCHIVADA',
      'nota_archivada', 'NO INCLUIR ACTIVIDAD ARCHIVADA', 'Prueba', `${desde}T12:30:00.000Z`]);
    for (let indice = 0; indice < 205; indice++) {
      tx.run(`INSERT INTO actividad
        (proyecto_id,tablero_id,tarjeta_id,tarjeta_titulo,tipo,detalle,actor,created_at)
        VALUES (?,?,?,?,?,?,?,?)`,
      [proyecto.id, tablero, tarjeta, 'Tarjeta sintética', 'nota_paginacion',
        `MARCA_PAGINACION_${String(indice).padStart(3, '0')}`, 'Prueba', `${desde}T05:00:00.000Z`]);
    }
    for (const instante of [`${desde}T12:00:00.000Z`, `${desde}T15:00:00.000Z`,
      `${diaSiguiente}T00:00:00.000Z`]) {
      tx.run(`INSERT INTO actividad
        (proyecto_id,tablero_id,tarjeta_id,tarjeta_titulo,tipo,detalle,actor,created_at)
        VALUES (?,?,?,?,?,?,?,?)`,
      [proyecto.id, tablero, tarjeta, 'Tarjeta sintética', 'nota_horaria',
        'Prueba horaria UTC', 'Prueba', instante]);
    }
    tx.run(`INSERT INTO actividad
      (proyecto_id,tablero_id,tarjeta_id,tarjeta_titulo,tipo,detalle,actor,created_at)
      VALUES (?,?,?,?,?,?,?,?)`,
    [proyecto.id, otroTablero, otraTarjeta, 'NO INCLUIR TABLERO', 'nota_otro_tablero',
      'MARCA_OTRO_TABLERO', 'Prueba', `${desde}T06:00:00.000Z`]);
  });

  check(PSA.formatFechaHora('2026-03-02T03:00:00.000Z').includes('02/03/2026') &&
    PSA.formatFechaHora('2026-03-02T03:00:00.000Z').includes('00:00'),
  'Los timestamps UTC se representan en hora de Buenos Aires');
  check(PSA.formatFechaHora('2026-03-02T12:00:00.000Z').includes('09:00') &&
    PSA.formatFechaHora('2026-03-02T15:00:00.000Z').includes('12:00') &&
    PSA.formatFechaHora('2026-03-02T00:00:00.000Z').includes('01/03/2026') &&
    PSA.formatFechaHora('2026-03-02T00:00:00.000Z').includes('21:00'),
  'Los casos UTC 12:00, 15:00 y 00:00 se convierten a hora civil de Buenos Aires');
  check(PSA.formatFechaHora('2026-03-02 12:34:00').includes('02/03/2026') &&
    PSA.formatFechaHora('2026-03-02 12:34:00').includes('12:34') &&
    PSA.formatFechaHora('2026-03-02') === '02/03/2026',
  'Los timestamps históricos sin zona se interpretan como hora civil BA y las fechas puras no se desplazan');
  check(PSA.fechaEnBuenosAires('2026-03-02T02:59:59.000Z') === '2026-03-01' &&
    PSA.fechaEnBuenosAires('2026-03-02T03:00:00.000Z') === '2026-03-02',
  'La fecha de eventos se determina por Buenos Aires incluso en el cruce de medianoche');

  PSA.Tableros.abrirProyecto(proyecto.id);
  document.querySelector(`[data-accion="abrir"][data-id="${CSS.escape(tablero)}"]`).click();
  document.querySelector('[data-accion="reporte-semanal"]').click();
  const selectorTablero = document.getElementById('reporte-tablero');
  const fechaDesde = document.getElementById('reporte-desde');
  const fechaHasta = document.getElementById('reporte-hasta');
  const incluirActividades = document.getElementById('reporte-incluir-actividades');
  const botonPDF = document.getElementById('reporte-pdf');
  check(incluirActividades.checked, 'El checkbox de actividades aparece seleccionado por defecto');
  selectorTablero.value = '';
  selectorTablero.dispatchEvent(new Event('input', { bubbles: true }));
  check(botonPDF.disabled, 'El botón de impresión queda deshabilitado sin tablero seleccionado');
  selectorTablero.value = tablero;
  selectorTablero.dispatchEvent(new Event('input', { bubbles: true }));
  check(!botonPDF.disabled, 'El tablero y el período válido habilitan impresión sin vista previa');
  fechaHasta.value = '';
  fechaHasta.dispatchEvent(new Event('input', { bubbles: true }));
  check(botonPDF.disabled, 'Una fecha faltante deshabilita la impresión');
  fechaHasta.value = hasta;
  fechaHasta.dispatchEvent(new Event('input', { bubbles: true }));
  check(!botonPDF.disabled, 'Completar la fecha faltante vuelve a habilitar la impresión');
  fechaDesde.value = hasta;
  fechaHasta.value = desde;
  fechaHasta.dispatchEvent(new Event('input', { bubbles: true }));
  check(botonPDF.disabled, 'Un período invertido deshabilita la impresión');
  fechaDesde.value = desde;
  fechaHasta.value = hasta;
  fechaDesde.dispatchEvent(new Event('input', { bubbles: true }));
  check(!botonPDF.disabled, 'Corregir el período vuelve a habilitar la impresión');

  const printOriginal = window.print;
  let impresionesDirectas = 0;
  window.print = () => { impresionesDirectas++; };
  try {
    botonPDF.click();
    const documentoImpresion = document.getElementById('reporte-documento-impresion');
    check(impresionesDirectas === 1 && document.getElementById('reporte-documento').hidden &&
      document.body.classList.contains('printing-report') &&
      documentoImpresion.textContent.includes('MARCA_PAGINACION_000') &&
      documentoImpresion.textContent.includes('MARCA_PAGINACION_204'),
    'Imprimir directamente genera el documento completo sin mostrar la vista previa');
    const textoImpresionDirecta = documentoImpresion.textContent
      .replace(/Generado: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/, 'Generado: normalizado');
    window.dispatchEvent(new Event('afterprint'));
    check(documentoImpresion.hidden && !document.body.classList.contains('printing-report'),
      'Al finalizar la impresión directa se restaura la interfaz');
    window.print = printOriginal;
    document.getElementById('reporte-vista-previa').click();
    const textoVistaPrevia = document.getElementById('reporte-documento').textContent
      .replace(/Generado: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/, 'Generado: normalizado');
    check(textoVistaPrevia === textoImpresionDirecta,
      'La impresión directa y la vista previa contienen la misma información');
  } finally {
    window.print = printOriginal;
  }

  document.getElementById('reporte-vista-previa').click();
  const documento = document.getElementById('reporte-documento');
  check(!documento.hidden && documento.textContent.includes('MARCA_PAGINACION_000') &&
    documento.textContent.includes('MARCA_PAGINACION_204') &&
    documento.textContent.includes('MARCA_LIMITE_INCLUIDA') &&
    documento.textContent.indexOf('MARCA_LIMITE_INCLUIDA') < documento.textContent.indexOf('MARCA_PAGINACION_000') &&
    !documento.textContent.includes('MARCA_LIMITE_EXCLUIDA') &&
    !documento.textContent.includes('MARCA_OTRO_TABLERO'),
  'Vista previa pagina el historial, aplica días BA y excluye eventos de fuera de rango y otro tablero');
  check(documento.textContent.includes('Oficial de prueba') &&
    documento.textContent.includes('Etiqueta sintética') &&
    documento.textContent.includes('Seguimiento sintético relevante') &&
    documento.textContent.includes('Distribución actual por etapa'),
  'El reporte incluye datos relacionados de tarjeta, seguimiento y distribución actual');
  check(documento.textContent.includes('Tarjeta sin actividad') &&
    documento.textContent.includes('Tarjeta activa en lista Archivadas') &&
    documento.textContent.includes('NO INCLUIR TARJETA ARCHIVADA') === false &&
    !documento.textContent.includes('NO INCLUIR DESCRIPCIÓN ARCHIVADA') &&
    !documento.textContent.includes('NO INCLUIR ACTIVIDAD ARCHIVADA'),
  'El reporte incluye todas las tarjetas activas, aun en una lista llamada Archivadas, y excluye toda tarjeta y actividad archivada');
  check(documento.querySelectorAll('.report-card').length === 3 &&
    documento.textContent.includes('Creación:') && documento.textContent.includes('Vencimiento:') &&
    documento.querySelector('.report-card-meta').textContent.includes(lista.nombre),
  'Las tarjetas activas conservan los datos principales y no reservan espacios para archivadas');
  const temaReporteAnterior = document.documentElement.dataset.theme;
  const luminanciaCSS = color => {
    const canales = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(canal => {
      canal /= 255;
      return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
    });
    return canales[0] * 0.2126 + canales[1] * 0.7152 + canales[2] * 0.0722;
  };
  try {
    for (const tema of ['light', 'dark']) {
      PSA.Tema.aplicar(tema, false);
      const celda = documento.querySelector('.report-table td:nth-child(2)');
      const fondo = getComputedStyle(celda.closest('.report-document')).backgroundColor;
      const color = getComputedStyle(celda).color;
      const luminanciaTexto = luminanciaCSS(color);
      const luminanciaFondo = luminanciaCSS(fondo);
      const contraste = (Math.max(luminanciaTexto, luminanciaFondo) + 0.05) /
        (Math.min(luminanciaTexto, luminanciaFondo) + 0.05);
      check(color === 'rgb(31, 41, 55)' && contraste >= 4.5 && /^\d+$/.test(celda.textContent.trim()),
        `La cantidad de tarjetas conserva contraste ${contraste.toFixed(2)}:1 en tema ${tema}`);
    }
  } finally {
    PSA.Tema.aplicar(temaReporteAnterior === 'dark' ? 'dark' : 'light', false);
  }
  check(documento.textContent.includes('09:00') && documento.textContent.includes('12:00') &&
    documento.textContent.includes('21:00'),
  'El historial del reporte presenta los eventos UTC a la hora local de Buenos Aires');
  check(Array.from(documento.querySelectorAll('.report-card')).every(tarjetaDOM => {
    const fechas = Array.from(tarjetaDOM.querySelectorAll('.report-event-heading time'))
      .map(elemento => elemento.getAttribute('datetime'));
    return fechas.every((fecha, indice) => indice === 0 || fecha >= fechas[indice - 1]);
  }), 'Las actividades de cada tarjeta se presentan en orden cronológico bajo su tarjeta');
  check(!documento.querySelector('img, script') && documento.textContent.includes('<img src=x onerror=alert(1)>'),
    'Los datos de usuario se representan escapados en el documento');
  check(document.getElementById('reporte-documento-impresion').hidden &&
    document.getElementById('reporte-documento-impresion').textContent === documento.textContent,
  'El documento de impresión coincide con la vista previa y permanece oculto en pantalla');
  check(!documento.querySelector('.report-no-activity'),
    'La lista adicional de tarjetas sin actividad queda excluida por defecto, sin ocultar la tarjeta principal');
  const estadoAntesReporte = JSON.stringify({
    tarjetas: PSA.DB.consultar('SELECT id,titulo,archivada,updated_at FROM tarjetas ORDER BY id'),
    actividad: PSA.DB.consultar('SELECT id,tarjeta_id,detalle,created_at FROM actividad ORDER BY id')
  });
  const obtenerActividadOriginal = PSA.Trabajo.getActividad;
  let consultasActividad = 0;
  PSA.Trabajo.getActividad = function (...argumentos) {
    consultasActividad++;
    return obtenerActividadOriginal.apply(this, argumentos);
  };
  try {
    incluirActividades.checked = false;
    incluirActividades.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('reporte-vista-previa').click();
    const documentoSinActividades = document.getElementById('reporte-documento');
    check(consultasActividad === 0,
      'Con actividades y tarjetas sin actividad excluidas no se consulta el historial');
    check(documentoSinActividades.textContent.includes('Tarjeta <img src=x onerror=alert(1)>') &&
      documentoSinActividades.textContent.includes('Tarjeta sin actividad') &&
      documentoSinActividades.textContent.includes('Tarjeta activa en lista Archivadas') &&
      !documentoSinActividades.textContent.includes('MARCA_PAGINACION_000') &&
      !documentoSinActividades.textContent.includes('Actividad del período') &&
      !documentoSinActividades.textContent.includes('Otras actividades del tablero') &&
      !documentoSinActividades.querySelector('.report-events'),
    'Sin actividades se mantiene toda la información principal y se omiten eventos y secciones vacías');
    check(JSON.stringify({
      tarjetas: PSA.DB.consultar('SELECT id,titulo,archivada,updated_at FROM tarjetas ORDER BY id'),
      actividad: PSA.DB.consultar('SELECT id,tarjeta_id,detalle,created_at FROM actividad ORDER BY id')
    }) === estadoAntesReporte, 'Ambas variantes del reporte dejan intactos los registros SQLite sintéticos');
  } finally {
    PSA.Trabajo.getActividad = obtenerActividadOriginal;
    incluirActividades.checked = true;
    incluirActividades.dispatchEvent(new Event('input', { bubbles: true }));
  }
  document.getElementById('reporte-sin-actividad').checked = true;
  document.getElementById('reporte-sin-actividad').dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('reporte-vista-previa').click();
  check(document.getElementById('reporte-documento').querySelector('.report-no-activity')
    ?.textContent.includes('Tarjeta sin actividad'),
    'La sección de tarjetas sin actividad se incorpora solo cuando se solicita');

  let impresiones = 0;
  window.print = () => { impresiones++; };
  try {
    document.getElementById('reporte-pdf').click();
    check(impresiones === 1 && document.body.classList.contains('printing-report') &&
      document.title.includes(desde) && document.title.includes(hasta),
    'La acción de PDF usa el diálogo nativo de impresión con nombre de archivo asociado al período');
    window.dispatchEvent(new Event('afterprint'));
    check(!document.body.classList.contains('printing-report'), 'La presentación vuelve al estado normal tras la impresión');
  } finally {
    window.print = printOriginal;
    document.getElementById('reporte-dialog').close();
  }
  return { resultados, tableroId: tablero, rango: { desde, hasta } };
};

window.probarColoresCSSOM = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const hojaImportada = document.getElementById('app-styles').sheet;
  const descriptorReglas = Object.getOwnPropertyDescriptor(hojaImportada, 'cssRules');
  const descriptorInsertar = Object.getOwnPropertyDescriptor(hojaImportada, 'insertRule');
  let accesos = 0;
  const bloquear = () => {
    accesos++;
    throw new DOMException('Cannot access rules (prueba sintética)', 'SecurityError');
  };
  Object.defineProperty(hojaImportada, 'cssRules', { configurable: true, get: bloquear });
  Object.defineProperty(hojaImportada, 'insertRule', { configurable: true, value: bloquear });
  try {
    const fase5 = await probarFase5Tableros();
    resultados.push(...fase5.resultados);
    check(accesos === 0, 'CSSOM: no se accede a la hoja importada restringida');
    check(document.getElementById('tableros-error').textContent === '' &&
      document.querySelector('.work-card'), 'CSSOM: Tableros y tarjetas se renderizan sin error');
    const distintivo = document.querySelector('.work-badge.work-color-336699-light');
    check(distintivo && getComputedStyle(distintivo).backgroundColor === 'rgb(51, 102, 153)' &&
      getComputedStyle(distintivo).color === 'rgb(255, 255, 255)', 'CSSOM: colores y contraste conservados');
    resultados.push(...verificarSeguridadInterfaz().resultados);

    const propia = document.adoptedStyleSheets.find(hoja => Array.from(hoja.cssRules)
      .some(regla => regla.selectorText === '.work-color-336699-light'));
    const insertar = propia.insertRule;
    const descriptorPropio = Object.getOwnPropertyDescriptor(propia, 'insertRule');
    Object.defineProperty(propia, 'insertRule', { configurable: true, value: bloquear });
    try {
      await PSA.Trabajo.guardarEtiqueta({ nombre: 'Color con fallo sintético', color: '#a1b2c3' });
      PSA.Tableros.render();
      check(document.getElementById('tableros-error').textContent === '' &&
        document.getElementById('catalogo-etiquetas').textContent.includes('Color con fallo sintético'),
      'CSSOM: fallo de inserción conserva render y estilo predeterminado');
    } finally {
      if (descriptorPropio) Object.defineProperty(propia, 'insertRule', descriptorPropio);
      else delete propia.insertRule;
    }
    check(propia.insertRule === insertar, 'CSSOM: restauración del método tras la prueba');
    PSA.Tableros.render();
    check(document.querySelector('.catalog-color.work-color-a1b2c3-dark') &&
      document.querySelectorAll('[style]').length === 0,
    'CSSOM: reintento aplica color sin estilos inline');
  } finally {
    if (descriptorReglas) Object.defineProperty(hojaImportada, 'cssRules', descriptorReglas);
    else delete hojaImportada.cssRules;
    if (descriptorInsertar) Object.defineProperty(hojaImportada, 'insertRule', descriptorInsertar);
    else delete hojaImportada.insertRule;
  }
  return { resultados };
};

window.verificarSeguridadInterfaz = function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const politica = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '';
  check(politica.includes("default-src 'self'") && politica.includes("script-src 'self'") &&
    politica.includes("style-src 'self'") && politica.includes("object-src 'none'") &&
    politica.includes("'wasm-unsafe-eval'") && !politica.includes("'unsafe-inline'") &&
    !politica.includes("'unsafe-eval'"), 'CSP restrictiva sin excepciones inseguras');
  const eventosInline = Array.from(document.querySelectorAll('*')).some(elemento =>
    Array.from(elemento.attributes).some(atributo => /^on[a-z]+$/i.test(atributo.name)));
  check(!eventosInline, 'La interfaz activa no tiene manejadores inline');
  check(!Array.from(document.scripts).some(script => !script.src && script.textContent.trim()),
    'La interfaz activa no tiene bloques de script inline');
  check(document.querySelectorAll('[style]').length === 0, 'La interfaz renderizada no tiene estilos inline');
  check(PSA.DB.useSQLite, 'sql.js y WebAssembly inicializaron bajo CSP');

  const distintivo = document.querySelector('.work-badge[class*="work-color-"]');
  const claseColor = distintivo && Array.from(distintivo.classList)
    .find(clase => clase.startsWith('work-color-'));
  const colorRegla = claseColor && document.adoptedStyleSheets
    .flatMap(hoja => Array.from(hoja.cssRules))
    .filter(regla => regla.selectorText === '.' + claseColor);
  check(!!distintivo && !!colorRegla && colorRegla.length === 1 &&
    getComputedStyle(distintivo).backgroundColor !== 'rgba(0, 0, 0, 0)',
  'Los colores validados usan una sola regla en una hoja construida del documento');

  const guardarOriginal = PSA.Proyectos.guardarProyecto;
  let llamadas = 0;
  try {
    PSA.Proyectos.guardarProyecto = () => { llamadas++; };
    document.querySelector('[data-action="project-save"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
  } finally {
    PSA.Proyectos.guardarProyecto = guardarOriginal;
  }
  check(llamadas === 1, 'El listener delegado ejecuta una acción una sola vez');
  return { resultados };
};

window.probarFase7Dashboard = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const fecha = dias => {
    const valor = new Date();
    valor.setDate(valor.getDate() + dias);
    return `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`;
  };
  const guardarDialogo = async () => {
    document.querySelector('#trabajo-form').requestSubmit();
    for (let intento = 0; intento < 1000; intento++) {
      if (!PSA.DB.ocupado) { await Promise.resolve(); return; }
      await Promise.resolve();
    }
    throw new Error('La escritura del acceso rápido no finalizó.');
  };
  const indicador = nombre => Array.from(document.querySelectorAll('#dash-work-stats .stat'))
    .find(elemento => elemento.querySelector('.lbl').textContent === nombre);
  check(!document.querySelector('#dash-no-disponible').classList.contains('hidden') &&
    document.querySelector('#dash-no-disponible').textContent.includes('Conecte una base') &&
    document.querySelector('#dash-work-stats').textContent.trim() === '',
  'Sin base no presenta ceros ni estadísticas simuladas');
  await window.prepararPruebaTableros();
  PSA.Dashboard.render();
  check(document.querySelector('#dash-crear-tablero').disabled &&
    document.querySelector('#dash-crear-tarjeta').disabled &&
    document.querySelector('#dash-quick-status').textContent.includes('Cree un proyecto'),
  'Sin proyectos, explica el requisito y evita abrir un formulario de tablero inválido');
  const proyecto = {
    id: 'fase7-proyecto', nombre: 'Proyecto fase 7', responsable: 'Responsable local',
    division: 'Prueba', inicio: fecha(0), meta: '', fin: '', estado: 'En curso', avance: 50,
    implementacion: 'No iniciado', cumplimiento: 'En curso (pendiente de evaluar)',
    objetivo: '', resultado: '', observaciones: ''
  };
  await PSA.DB.saveProyecto(proyecto, true);
  PSA.renderTodo();
  check(Array.from(document.querySelectorAll('#dash-work-stats .stat'))
    .find(elemento => elemento.querySelector('.lbl').textContent === 'Tableros activos')
    .querySelector('.num').textContent === '0' &&
    !document.querySelector('#dash-crear-tablero').disabled &&
    document.querySelector('#dash-nueva-tarjeta-ayuda').textContent.includes('Cree un tablero'),
  'Con proyecto pero sin tableros, habilita crear tablero y explica cómo crear tarjetas');
  const tablero = await PSA.Trabajo.guardarTablero({ proyecto_id: proyecto.id, nombre: 'Tablero con tareas' });
  const listas = PSA.Trabajo.getListas(tablero);
  const listaRevision = listas.find(lista => lista.categoria === 'en_revision');
  const pendienteHoy = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Panel hoy', prioridad: 'Urgente',
    vencimiento: fecha(0)
  });
  const cursoAtrasada = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[1].id, titulo: 'Panel atrasada', prioridad: 'Alta',
    vencimiento: fecha(-1)
  });
  const revisionPronto = await PSA.Trabajo.guardarTarjeta({
    lista_id: listaRevision.id, titulo: 'Panel próxima', prioridad: 'Media',
    vencimiento: fecha(2)
  });
  const completadaAtrasada = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[4].id, titulo: 'Panel completada', prioridad: 'Baja',
    vencimiento: fecha(-2)
  });
  const sinVencimiento = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Panel sin vencimiento', prioridad: 'Media'
  });
  const archivada = await PSA.Trabajo.guardarTarjeta({
    lista_id: listas[0].id, titulo: 'Panel archivada', prioridad: 'Alta'
  });
  await PSA.Trabajo.archivar('tarjeta', archivada, true);
  const tableroVacio = await PSA.Trabajo.guardarTablero({
    proyecto_id: proyecto.id, nombre: 'Tablero vacío'
  });
  const ubicaciones = JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion]));
  PSA.renderTodo();
  PSA.cambiarTab('v-dashboard', 'v-dashboard');

  check(indicador('Tableros activos').querySelector('.num').textContent === '2',
    'Cuenta únicamente tableros activos de proyectos activos');
  check(indicador('Tarjetas activas').querySelector('.num').textContent === '5',
    'Cuenta una vez las tarjetas no archivadas y excluye archivadas');
  check(indicador('Pendientes').querySelector('.num').textContent === '2' &&
    indicador('En curso').querySelector('.num').textContent === '1' &&
    indicador('Completadas').querySelector('.num').textContent === '1',
  'Agrupa por categoría funcional y marca explícita de completitud');
  check(indicador('En revisión, bloqueadas u otras etapas').querySelector('.num').textContent === '1',
    'Conserva categorías funcionales distintas en otras etapas');
  check(document.querySelector('#dash-vencimiento-conteo').textContent.includes('1Vencen hoy') &&
    document.querySelector('#dash-vencimiento-conteo').textContent.includes('2Hoy y próximos 6 días') &&
    document.querySelector('#dash-vencimiento-conteo').textContent.includes('1Atrasadas') &&
    document.querySelector('#dash-vencimiento-conteo').textContent.includes('1Sin vencimiento'),
  'Calcula vencimientos inclusivos y excluye completadas y sin fecha de atrasadas');
  check(document.querySelector('#dash-vencimientos-lista').textContent.includes('Panel hoy') &&
    document.querySelector('#dash-vencimientos-lista').textContent.includes('Panel atrasada') &&
    document.querySelector('#dash-vencimientos-lista').textContent.includes('Panel próxima') &&
    !document.querySelector('#dash-vencimientos-lista').textContent.includes('Panel completada'),
  'Lista tareas de vencimiento y abreviatura con datos reales');
  const prioridades = Array.from(document.querySelectorAll('#dash-prioridades-conteo .dashboard-priority-count'))
    .map(elemento => [elemento.querySelector('.dashboard-priority-label').textContent,
      elemento.querySelector('strong').textContent]);
  check(JSON.stringify(prioridades) === JSON.stringify([
    ['Crítica', '1'], ['Alta', '1'], ['Media', '2'], ['Baja', '1']
  ]),
  'Cuenta las cuatro prioridades y representa Urgente como Crítica');
  check(document.querySelector('#dash-prioridades-lista [data-dashboard-card-id="' + pendienteHoy + '"]') &&
    document.querySelector('#dash-prioridades-lista [data-dashboard-card-id="' + cursoAtrasada + '"]'),
  'Prioridades Crítica y Alta enlazan a sus tarjetas existentes');

  const progresos = document.querySelectorAll('#dash-tableros-progreso [role="progressbar"]');
  check(progresos.length === 1 && progresos[0].getAttribute('aria-valuenow') === '20' &&
    document.querySelector('#dash-tableros-progreso').textContent.includes('Sin tarjetas activas') &&
    document.querySelector('#dash-tableros-progreso').textContent.includes('No hay porcentaje'),
  'Calcula progreso con activas y completitud explícita, y no divide tableros vacíos');
  check(document.querySelectorAll('#dash-actividad-reciente > li.dashboard-activity-item').length === 6 &&
    !document.querySelector('#dash-actividad-reciente .dashboard-empty'),
  'Muestra actividad reciente limitada usando eventos persistidos');
  const eventosPanel = PSA.Trabajo.getActividad({ limite: 6 });
  const filasActividad = Array.from(document.querySelectorAll('#dash-actividad-reciente > li.dashboard-activity-item'));
  check(filasActividad.length === eventosPanel.length &&
    new Set(eventosPanel.map(evento => evento.id)).size === filasActividad.length,
  'Cada evento persistido se muestra una vez, aunque una tarjeta tenga varios eventos');
  check(JSON.stringify(PSA.Trabajo.getTarjetas().map(t => [t.id, t.lista_id, t.posicion])) === ubicaciones,
    'El render del panel no cambia etapas ni posiciones persistidas');
  for (const tarjeta of PSA.Trabajo.getTarjetas().filter(t => t.tablero_id === tablero && !t.archivada)) {
    await PSA.Trabajo.guardarTarjeta({
      id: tarjeta.id, lista_id: tarjeta.lista_id, titulo: tarjeta.titulo, completada: 1
    });
  }
  PSA.renderTodo();
  check(document.querySelector(`#dash-tableros-progreso [role="progressbar"][aria-valuenow="100"]`),
    'Un tablero con todas sus tarjetas activas completadas muestra 100%');
  for (const tarjeta of PSA.Trabajo.getTarjetas().filter(t => t.tablero_id === tablero && !t.archivada)) {
    await PSA.Trabajo.guardarTarjeta({
      id: tarjeta.id, lista_id: tarjeta.lista_id, titulo: tarjeta.titulo, completada: 0
    });
  }
  PSA.renderTodo();
  check(document.querySelector(`#dash-tableros-progreso [role="progressbar"][aria-valuenow="0"]`),
    'Un tablero sin tarjetas completadas muestra 0%');
  for (const lista of listas) await PSA.Trabajo.archivar('lista', lista.id, true);
  PSA.renderTodo();
  document.querySelector('#dash-nueva-tarjeta-tablero').value = tablero;
  document.querySelector('#dash-nueva-tarjeta-tablero').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelector('#dash-nueva-tarjeta-lista').disabled &&
    document.querySelector('#dash-nueva-tarjeta-ayuda').textContent.includes('No hay etapas activas'),
  'Sin etapas activas, explica por qué no se puede crear una tarjeta');
  for (const lista of listas) await PSA.Trabajo.archivar('lista', lista.id, false);
  PSA.renderTodo();

  const anteriorActividad = PSA.Trabajo.getActividad;
  PSA.Trabajo.getActividad = () => { throw new Error('Fallo sintético de lectura de actividad'); };
  PSA.Dashboard.render();
  check(document.querySelector('#dash-actividad-error').textContent.includes('Fallo sintético') &&
    !document.querySelector('#dash-data').classList.contains('hidden'),
  'Informa un error de actividad sin ocultar métricas consultadas correctamente');
  PSA.Trabajo.getActividad = anteriorActividad;
  const anteriorTarjetas = PSA.Trabajo.getTarjetas;
  PSA.Trabajo.getTarjetas = () => { throw new Error('Fallo sintético de lectura de tarjetas'); };
  PSA.Dashboard.render();
  check(document.querySelector('#dash-error').textContent.includes('Fallo sintético') &&
    document.querySelector('#dash-data').classList.contains('hidden'),
  'No muestra estadísticas con apariencia válida cuando falla la consulta principal');
  PSA.Trabajo.getTarjetas = anteriorTarjetas;
  PSA.Dashboard.render();

  document.querySelector('[data-dashboard-card-id="' + pendienteHoy + '"]').click();
  check(document.querySelector('#trabajo-dialog').open &&
    document.querySelector('#trabajo-form [name="titulo"]').value === 'Panel hoy',
  'Abrir tareas del panel reutiliza el editor existente');
  document.querySelector('#trabajo-dialog-cancelar').click();
  document.querySelector('[data-dashboard-board-id="' + tableroVacio + '"]').click();
  check(document.querySelector('#v-tableros').classList.contains('active') &&
    document.querySelector('#tablero-titulo').textContent === 'Tablero vacío',
  'El progreso abre el tablero correspondiente con la navegación existente');
  PSA.cambiarTab('v-dashboard', 'v-dashboard');
  document.querySelector('#dash-nueva-tarjeta-tablero').value = tablero;
  document.querySelector('#dash-nueva-tarjeta-tablero').dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('#dash-nueva-tarjeta-lista').value = listas[0].id;
  document.querySelector('#dash-crear-tarjeta').click();
  check(document.querySelector('#trabajo-dialog').open &&
    document.querySelector('#trabajo-form [name="titulo"]').value === '' &&
    document.querySelector('#trabajo-dialog-contexto').textContent.includes('Tablero con tareas'),
  'Crear tarjeta desde el acceso rápido reutiliza el editor y solicita título obligatorio');
  document.querySelector('#trabajo-form [name="titulo"]').value = 'Tarjeta del acceso rápido';
  await guardarDialogo();
  check(indicador('Tarjetas activas').querySelector('.num').textContent === '6' &&
    document.querySelector('#dash-actividad-reciente').textContent.includes('Tarjeta del acceso rápido'),
  'El panel actualiza tarjetas y actividad sin recargar tras un guardado confirmado');
  document.querySelector('#dash-crear-tablero').click();
  check(document.querySelector('#trabajo-dialog').open &&
    document.querySelector('#trabajo-dialog-titulo').textContent === 'Crear tablero',
  'Crear tablero reutiliza el formulario existente');
  document.querySelector('#trabajo-dialog-cancelar').click();

  document.querySelector('#tab-dashboard').focus();
  document.querySelector('#tab-dashboard').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  check(document.querySelector('#tab-proyectos').getAttribute('aria-selected') === 'true' &&
    document.querySelector('#v-proyectos').classList.contains('active'),
  'La navegación por flecha actualiza la pestaña seleccionada y la vista');
  document.querySelector('#tab-proyectos').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  check(document.querySelector('#tab-dashboard').getAttribute('aria-selected') === 'true' &&
    document.querySelector('#v-dashboard').classList.contains('active'),
  'La navegación Home regresa al panel de control');
  check(document.querySelector('#dash-crear-tarjeta').disabled === false,
    'Las acciones rápidas quedan disponibles con tablero y etapa activos');

  return { resultados };
};


window.probarAdministracionDatosB3B4 = async function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  await prepararPruebaTableros();
  const activo = window.__archivoPruebaTableros;
  document.getElementById('p-nombre').value = 'Proyecto sintético restauración';
  document.getElementById('p-responsable').value = 'Responsable de prueba';
  document.getElementById('p-inicio').value = '2026-11-07';
  await PSA.Proyectos.guardarProyecto();
  const bytesActivos = activo.datos.slice();
  const fuente = {
    kind: 'file', name: 'respaldo-browser-sintetico.db', datos: bytesActivos.slice(), escrituras: 0,
    async isSameEntry(otro) { return this === otro; },
    async getFile() { const copia = this.datos.slice(); return { arrayBuffer: async () => copia.buffer }; }
  };
  const preparada = await PSA.DB.prepararRestauracion(fuente);
  check(preparada.preparada && preparada.versionEsquema === PSA.Esquema.VERSION,
    'B3 browser: respaldo sintético se valida y prepara');
  let destino = null;
  const selectorAnterior = window.showDirectoryPicker;
  const selectorArchivoAnterior = window.showSaveFilePicker;
  window.showSaveFilePicker = undefined;
  window.showDirectoryPicker = async () => ({
    kind: 'directory', name: 'Restauraciones sintéticas',
    async getFileHandle(nombre, opciones) {
      if (!opciones?.create) throw new DOMException('No existe', 'NotFoundError');
      destino = {
        kind: 'file', name: nombre, datos: new Uint8Array(), escrituras: 0,
        async isSameEntry(otro) { return this === otro; },
        async getFile() { const copia = this.datos.slice(); return { arrayBuffer: async () => copia.buffer }; },
        async createWritable() {
          const archivo = this;
          let temporal;
          return {
            async write(data) { temporal = data.slice(); },
            async close() { archivo.datos = temporal; archivo.escrituras++; },
            async abort() { temporal = undefined; }
          };
        }
      };
      return destino;
    }
  });
  try {
    const restaurada = await PSA.DB.restaurarBackup();
    check(restaurada.ok && restaurada.conexionActivaConservada && destino?.escrituras === 1,
      'B3 browser: restauración confirmada en archivo nuevo');
    check(activo.datos.length === bytesActivos.length && activo.datos.every((v, i) => v === bytesActivos[i]) &&
      fuente.datos.every((v, i) => v === bytesActivos[i]),
    'B3 browser: base activa y respaldo fuente permanecen intactos');
    check(destino.datos.length === bytesActivos.length && destino.datos.every((v, i) => v === bytesActivos[i]),
      'B3 browser: destino restaurado coincide byte a byte');
    const historial = await PSA.DB.listarHistorialBackups();
    check(historial.some(item => item.tipo === 'restauracion' && item.resultado === 'preparada') &&
      historial.some(item => item.tipo === 'restauracion' && item.resultado === 'exitosa'),
    'B4 browser: historial registra preparación y restauración sin contenido funcional');
    check(document.querySelectorAll('#v-datos [style], #v-datos [onclick], #v-datos [onchange]').length === 0,
      'B4 browser: interfaz de administración no incorpora estilos ni handlers inline');

    // Simula el flujo de selección HTML con un File real, sin abrir un diálogo del SO.
    const inputRespaldo = document.getElementById('datos-restore-file');
    const botonPreparar = document.querySelector('[data-action="restore-prepare"]');
    const botonAplicar = document.querySelector('[data-action="restore-apply"]');
    check(!!inputRespaldo && inputRespaldo.type === 'file',
      'B3 browser: existe el selector HTML nativo para archivos de respaldo');
    const clickOriginal = inputRespaldo.click;
    try {
      inputRespaldo.click = () => {};
      const archivoSeleccionado = new File([PSA.DB.exportarDB()], 'respaldo-selector-html.db', { type: 'application/octet-stream' });
      const transferencia = new DataTransfer();
      transferencia.items.add(archivoSeleccionado);
      Object.defineProperty(inputRespaldo, 'files', { configurable: true, value: transferencia.files });
      botonPreparar.click();
      inputRespaldo.dispatchEvent(new Event('change', { bubbles: true }));
      for (let espera = 0; espera < 100 && botonAplicar.disabled; espera++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      check(!botonAplicar.disabled && document.getElementById('datos-restore-detail').textContent.includes(archivoSeleccionado.name),
        'B3 browser: File seleccionado por input HTML se lee, valida y prepara');
      PSA.cancelarRestauracionUI();
    } finally {
      inputRespaldo.click = clickOriginal;
      try { delete inputRespaldo.files; } catch (_) {}
    }
  } finally {
    window.showDirectoryPicker = selectorAnterior;
    window.showSaveFilePicker = selectorArchivoAnterior;
  }
  return { resultados, archivo: Array.from(destino?.datos || []) };
};


window.probarTemaVisualVertex = function () {
  const resultados = [];
  const check = (valor, nombre) => {
    if (!valor) throw new Error(nombre);
    resultados.push(nombre);
  };
  const boton = document.getElementById('btn-theme-toggle');
  check(!!boton, 'Tema: existe el control accesible en la cabecera');
  check(!Array.from(document.querySelectorAll('.badge')).some(el => /PSA\s*[·-]\s*AVSEC/i.test(el.textContent)),
    'Tema: etiqueta PSA-AVSEC eliminada de la interfaz activa');
  const anterior = document.documentElement.dataset.theme;
  let preferenciaAnterior = null;
  try { preferenciaAnterior = localStorage.getItem('vertex-theme'); } catch (_) {}
  try {
    PSA.Tema.aplicar('light');
    check(document.documentElement.dataset.theme === 'light' && localStorage.getItem('vertex-theme') === 'light',
      'Tema: aplica y persiste el modo claro');
    PSA.Tema.alternar();
    check(document.documentElement.dataset.theme === 'dark' && boton.getAttribute('aria-pressed') === 'true',
      'Tema: alterna al modo oscuro y expone el estado accesible');
    check(getComputedStyle(document.body).backgroundColor !== '', 'Tema: el documento conserva estilo calculado');
    PSA.Tema.alternar();
    check(document.documentElement.dataset.theme === 'light' && boton.getAttribute('aria-pressed') === 'false',
      'Tema: permite volver al modo claro');
  } finally {
    if (anterior === 'dark' || anterior === 'light') PSA.Tema.aplicar(anterior, false);
    else PSA.Tema.aplicar('light', false);
    try {
      if (preferenciaAnterior === null) localStorage.removeItem('vertex-theme');
      else localStorage.setItem('vertex-theme', preferenciaAnterior);
    } catch (_) {}
  }
  return { resultados };
};
