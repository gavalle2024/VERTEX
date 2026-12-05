'use strict';

(function () {
  const PSA = window.PSA;
  const CATEGORIAS = {
    pendiente: 'Pendiente', en_curso: 'En curso', en_revision: 'En revisión',
    bloqueado: 'Bloqueado', completado: 'Completado'
  };
  let tableroId = null;
  let editor = null;
  let origenFoco = null;
  let formularioInicial = '';
  let tarjetasSeleccionadas = new Set();
  let arrastre = null;
  let cuadroAutoScroll = null;
  let puntoAutoScroll = null;
  let tiempoAutoScroll = null;
  let seccionAcordeonAbierta = 'tableros';
  const coloresInsertados = new Set();
  let hojaColores = null;
  let avisoColores = false;
  let origenFichaTablero = null;
  const $ = id => document.getElementById(id);
  const e = valor => PSA.escapeHtml(valor);
  const dialog = () => $('trabajo-dialog');

  function _abrirSeccionAcordeon(seccion) {
    const vista = $('v-tableros');
    const disparadores = Array.from(vista.querySelectorAll('[data-board-accordion-trigger]'));
    if (!disparadores.some(boton => boton.dataset.boardAccordionTrigger === seccion)) return;
    seccionAcordeonAbierta = seccion;
    disparadores.forEach(boton => {
      const abierta = boton.dataset.boardAccordionTrigger === seccionAcordeonAbierta;
      const panel = $(boton.getAttribute('aria-controls'));
      boton.setAttribute('aria-expanded', String(abierta));
      boton.closest('[data-board-accordion-item]')?.classList.toggle('is-open', abierta);
      if (panel) {
        panel.toggleAttribute('inert', !abierta);
        panel.setAttribute('aria-hidden', String(!abierta));
      }
    });
  }

  function _claseColor(color) {
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return '';
    const hexadecimal = color.toLowerCase();
    const rgb = parseInt(hexadecimal.slice(1), 16);
    const canales = [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255].map(canal => {
      const normalizado = canal / 255;
      return normalizado <= 0.04045 ? normalizado / 12.92 : ((normalizado + 0.055) / 1.055) ** 2.4;
    });
    const luminancia = 0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2];
    const textoClaro = 1.05 / (luminancia + 0.05) >= (luminancia + 0.05) / 0.05;
    const clase = 'work-color-' + hexadecimal.slice(1) + (textoClaro ? '-light' : '-dark');
    if (!coloresInsertados.has(clase)) {
      try {
        if (!hojaColores) {
          const candidata = new CSSStyleSheet();
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, candidata];
          hojaColores = candidata;
        }
        hojaColores.insertRule(`.${clase}{background-color:${hexadecimal};color:${textoClaro ? '#fff' : '#000'}}`, coloresInsertados.size);
        coloresInsertados.add(clase);
        avisoColores = false;
      } catch (error) {
        if (!avisoColores) console.warn('[PSA.Tableros] No se pudo aplicar el color de etiqueta; se conserva el estilo predeterminado:', error);
        avisoColores = true;
        return '';
      }
    }
    return ' ' + clase;
  }

  function _claseColorLista(color) {
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return '';
    const hex = color.toLowerCase();
    const componentes = [1, 3, 5].map(i => {
      const canal = parseInt(hex.slice(i, i + 2), 16) / 255;
      return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
    });
    const luminancia = 0.2126 * componentes[0] + 0.7152 * componentes[1] + 0.0722 * componentes[2];
    const clase = 'work-list-color-' + hex.slice(1);
    if (!coloresInsertados.has(clase)) {
      try {
        if (!hojaColores) {
          const candidata = new CSSStyleSheet();
          document.adoptedStyleSheets = [...document.adoptedStyleSheets, candidata];
          hojaColores = candidata;
        }
        hojaColores.insertRule(`:root .kanban-list-header.${clase}{background:${hex};color:${luminancia > 0.179 ? '#000' : '#fff'}}`, coloresInsertados.size);
        coloresInsertados.add(clase);
        avisoColores = false;
      } catch (error) {
        if (!avisoColores) console.warn('[PSA.Tableros] No se pudo aplicar el color de etapa:', error);
        avisoColores = true;
        return '';
      }
    }
    return ' work-list-custom ' + clase;
  }

  function _cerrarFichaTablero(enfocar = false) {
    const origen = origenFichaTablero;
    if (origen) origen.setAttribute('aria-expanded', 'false');
    origenFichaTablero = null;
    $('tablero-ficha').hidden = true;
    if (enfocar && origen?.isConnected && $('v-tableros').classList.contains('active')) origen.focus({ preventScroll: true });
  }

  function _abrirFichaTablero(boton, enfocar = true) {
    const tablero = PSA.Trabajo.getTableros().find(fila => fila.id === boton.dataset.id);
    if (!tablero) throw new Error('El tablero ya no existe.');
    if (origenFichaTablero) origenFichaTablero.setAttribute('aria-expanded', 'false');
    origenFichaTablero = boton;
    $('tablero-ficha-contenido').innerHTML = `<h3 id="tablero-ficha-titulo">${e(tablero.nombre)}</h3>
      <dl><div class="calendar-info-field"><dt>Descripción</dt><dd class="preserve-text">${e(tablero.descripcion || 'Sin descripción.')}</dd></div></dl>`;
    const ficha = $('tablero-ficha');
    ficha.hidden = false;
    if (enfocar) ficha.scrollTop = 0;
    boton.setAttribute('aria-expanded', 'true');
    PSA.FichaInformativa.posicionar(ficha, boton);
    if (enfocar) ficha.focus({ preventScroll: true });
  }

  function _boton(texto, accion, id, deshabilitado = false) {
    return `<button type="button" class="btn btn-ghost btn-sm" data-accion="${accion}"
      data-id="${e(id)}"${deshabilitado ? ' disabled' : ''}>${e(texto)}</button>`;
  }

  function _botonMenuTarjeta(texto, accion, id, icono, deshabilitado = false) {
    return `<button type="button" class="work-card-menu-action" data-accion="${accion}"
      data-id="${e(id)}" aria-label="${e(texto)}"${deshabilitado ? ' disabled' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icono}</svg>
      <span class="work-card-menu-tooltip" role="tooltip">${e(texto)}</span>
    </button>`;
  }

  function _botonMenuEtapa(texto, accion, id, icono, deshabilitado = false) {
    return `<button type="button" class="work-list-menu-action" data-accion="${accion}"
      data-id="${e(id)}" aria-label="${e(texto)}"${deshabilitado ? ' disabled' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icono}</svg>
      <span class="work-list-menu-tooltip" aria-hidden="true">${e(texto)}</span>
    </button>`;
  }

  function _opciones(filas, valor, nombre = 'nombre') {
    return filas.map(fila => `<option value="${e(fila.id)}"${fila.id === valor ? ' selected' : ''}>${e(fila[nombre])}</option>`).join('');
  }

  function _botonTablero(texto, accion, id, icono, deshabilitado = false) {
    return `<button type="button" class="board-preview-action" data-accion="${accion}"
      data-id="${e(id)}" aria-label="${e(texto)}"${deshabilitado ? ' disabled' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icono}</svg>
      <span class="board-preview-tooltip" aria-hidden="true">${e(texto)}</span>
    </button>`;
  }

  function _seleccion(id, filas) {
    const anterior = $(id).value;
    $(id).innerHTML = '<option value="">Todos los proyectos</option>' + _opciones(filas, anterior);
    if (!filas.some(p => p.id === anterior)) $(id).value = '';
  }

  function _tablero() {
    return PSA.Trabajo.getTableros().find(t => t.id === tableroId);
  }

  function _textoFiltro(valor) {
    return String(valor || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
  }

  function _filtrosTarjetasActivos() {
    return !!_textoFiltro($('filtro-tarjetas-texto').value) ||
      ['responsable', 'etiqueta', 'prioridad', 'lista', 'asignacion']
        .some(nombre => !!$('filtro-tarjetas-' + nombre).value) ||
      !!$('filtro-tarjetas-plazo').value ||
      !!$('filtro-fechas-desde').value || !!$('filtro-fechas-hasta').value;
  }

  function _filtrosTarjetas() {
    return {
      texto: _textoFiltro($('filtro-tarjetas-texto').value),
      responsable: $('filtro-tarjetas-responsable').value,
      etiqueta: $('filtro-tarjetas-etiqueta').value,
      prioridad: $('filtro-tarjetas-prioridad').value,
      lista: $('filtro-tarjetas-lista').value,
      asignacion: $('filtro-tarjetas-asignacion').value,
      plazo: $('filtro-tarjetas-plazo').value,
      desde: $('filtro-fechas-desde').value,
      hasta: $('filtro-fechas-hasta').value
    };
  }

  function _coincideTarjeta(tarjeta, filtros) {
    const responsables = (tarjeta.responsables || []).map(r => r.id);
    const etiquetas = (tarjeta.etiquetas || []).map(etiqueta => etiqueta.id);
    const texto = _textoFiltro(tarjeta.titulo + ' ' + tarjeta.descripcion);
    const fecha = tarjeta.vencimiento;
    const hoy = _hoy();
    const proximo = _sumarDias(hoy, 6);
    const coincidePlazo = !filtros.plazo ||
      (filtros.plazo === 'con' && !!fecha) ||
      (filtros.plazo === 'sin' && !fecha) ||
      (filtros.plazo === 'vencidas' && !tarjeta.completada && !!fecha && fecha < hoy) ||
      (filtros.plazo === 'hoy' && !tarjeta.completada && fecha === hoy) ||
      (filtros.plazo === 'proximos7' && !tarjeta.completada && !!fecha && fecha >= hoy && fecha <= proximo) ||
      (filtros.plazo === 'intervalo' && !!fecha &&
        (!filtros.desde || fecha >= filtros.desde) && (!filtros.hasta || fecha <= filtros.hasta) &&
        (!!filtros.desde || !!filtros.hasta));
    return coincidePlazo &&
      (!filtros.texto || texto.includes(filtros.texto)) &&
      (!filtros.responsable || responsables.includes(filtros.responsable)) &&
      (!filtros.etiqueta || etiquetas.includes(filtros.etiqueta)) &&
      (!filtros.prioridad || tarjeta.prioridad === filtros.prioridad) &&
      (!filtros.lista || tarjeta.lista_id === filtros.lista) &&
      (!filtros.asignacion || (filtros.asignacion === 'con' ? responsables.length > 0 : responsables.length === 0));
  }

  function _sumarDias(fecha, dias) {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    const resultado = new Date(Date.UTC(anio, mes - 1, dia + dias));
    return `${resultado.getUTCFullYear()}-${String(resultado.getUTCMonth() + 1).padStart(2, '0')}-${String(resultado.getUTCDate()).padStart(2, '0')}`;
  }

  function _actualizarOpcionesFiltro(listas) {
    const poner = (id, filas, todas) => {
      const select = $(id);
      const previo = select.value;
      select.innerHTML = `<option value="">${todas}</option>` + _opciones(filas, previo);
      if (!filas.some(fila => fila.id === previo)) select.value = '';
    };
    poner('filtro-tarjetas-responsable', PSA.Trabajo.getResponsables(), 'Todos');
    poner('filtro-tarjetas-etiqueta', PSA.Trabajo.getEtiquetas(), 'Todas');
    poner('filtro-tarjetas-lista', listas, 'Todas');
  }

  function _renderCatalogos() {
    const consultaResponsable = _textoFiltro($('buscar-responsables').value);
    const consultaEtiqueta = _textoFiltro($('buscar-etiquetas').value);
    const responsables = PSA.Trabajo.getResponsables().filter(fila =>
      ($('ver-responsables-inactivos').checked || !fila.archivado) &&
      _textoFiltro(fila.nombre).includes(consultaResponsable));
    const etiquetas = PSA.Trabajo.getEtiquetas().filter(fila =>
      ($('ver-etiquetas-inactivas').checked || !fila.archivado) &&
      _textoFiltro(fila.nombre).includes(consultaEtiqueta));
    $('catalogo-responsables').innerHTML = responsables.map(fila => `<div class="catalog-item">
      <span>${e(fila.nombre)}${fila.archivado ? ' · Inactivo' : ''}</span>
      <span class="actions">${_boton('Editar', 'responsable', fila.id, PSA.DB.ocupado)}
        ${_boton(fila.archivado ? 'Reactivar' : 'Desactivar', 'archivo-responsable', fila.id, PSA.DB.ocupado)}</span>
      </div>`).join('') || '<p class="empty">No hay responsables para esta búsqueda.</p>';
    $('catalogo-etiquetas').innerHTML = etiquetas.map(fila => {
      return `<div class="catalog-item">
      <span><span class="catalog-color${_claseColor(fila.color)}" aria-hidden="true"></span>
        ${e(fila.nombre)}${fila.archivado ? ' · Inactiva' : ''}</span>
      <span class="actions">${_boton('Editar', 'etiqueta', fila.id, PSA.DB.ocupado)}
        ${_boton(fila.archivado ? 'Reactivar' : 'Desactivar', 'archivo-etiqueta', fila.id, PSA.DB.ocupado)}</span>
      </div>`;
    }).join('') || '<p class="empty">No hay etiquetas para esta búsqueda.</p>';
  }

  function _bloqueado(tablero) {
    const proyecto = PSA.DB.getProyectos().find(p => p.id === tablero.proyecto_id);
    return !!tablero.archivado || !proyecto || !!proyecto.archivado;
  }

  function _hoy() {
    return PSA.fechaActualBuenosAires();
  }

  function _tarjetaHTML(tarjeta, bloqueada) {
    const hoy = _hoy();
    const fechaProxima = _sumarDias(hoy, 6);
    const vencida = !tarjeta.completada && tarjeta.vencimiento && tarjeta.vencimiento < hoy && !bloqueada;
    const prioridad = ['Alta', 'Urgente'].includes(tarjeta.prioridad) ? ' work-priority-high' : '';
    const seleccionada = tarjetasSeleccionadas.has(tarjeta.id);
    const noMovible = bloqueada || tarjeta.archivada || PSA.DB.ocupado;
    const arrastreDeshabilitado = _filtrosTarjetasActivos();
    const prioridadNombre = tarjeta.prioridad === 'Urgente' ? 'Crítica' : tarjeta.prioridad;
    const etiquetas = tarjeta.etiquetas || [];
    const responsables = tarjeta.responsables || [];
    const etiquetasHTML = etiquetas.map(etiqueta => {
      return `<span class="work-badge${etiqueta.archivado ? ' work-badge-inactive' : ''}${_claseColor(etiqueta.color)}">${e(etiqueta.nombre)}${etiqueta.archivado ? ' · Inactiva' : ''}</span>`;
    }).join('');
    const responsablesHTML = responsables.map(responsable =>
      `<span class="work-badge${responsable.archivado ? ' work-badge-inactive' : ''}">${e(responsable.nombre)}${responsable.archivado ? ' · Inactivo' : ''}</span>`
    ).join('');
    return `<article class="work-card${prioridad}${tarjeta.completada ? ' work-complete' : ''}${seleccionada ? ' work-selected' : ''}"
      data-card-id="${e(tarjeta.id)}" data-archived="${tarjeta.archivada ? 'true' : 'false'}">
      <div class="work-card-top no-print">
        <div class="work-card-tools">
          ${noMovible || arrastreDeshabilitado ? '' : `<span class="work-drag-handle" draggable="true" title="Arrastrar tarjeta"
            aria-label="Arrastrar ${e(tarjeta.titulo)}">⠿</span>`}
          <label class="work-select" title="Seleccionar tarjeta">
            <input class="tarjeta-seleccion" type="checkbox" data-id="${e(tarjeta.id)}"
              aria-label="Seleccionar ${e(tarjeta.titulo)}"${seleccionada ? ' checked' : ''}${bloqueada || tarjeta.archivada ? ' disabled' : ''}>
            <span>Seleccionar ${e(tarjeta.titulo)}</span>
          </label>
        </div>
        <details class="work-card-menu">
          <summary aria-label="Acciones de ${e(tarjeta.titulo)}" title="Acciones">⋮</summary>
          <div class="work-card-menu-panel" aria-label="Acciones de tarjeta">
            ${_botonMenuTarjeta('Ver historial', 'historial-tarjeta', tarjeta.id,
              '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2"/>', PSA.DB.ocupado)}
            ${_botonMenuTarjeta('Editar tarjeta', 'tarjeta', tarjeta.id,
              '<path d="m4 20 4.2-1 10.6-10.6a2 2 0 0 0-2.8-2.8L5.4 16.2 4 20ZM14.5 7.1l2.8 2.8"/>',
              PSA.DB.ocupado || bloqueada || tarjeta.archivada)}
            ${_botonMenuTarjeta(tarjeta.archivada ? 'Restaurar tarjeta' : 'Archivar tarjeta',
              'archivo-tarjeta', tarjeta.id,
              '<path d="M4 8h16v12H4V8Zm-1-4h18v4H3V4Zm6 8h6"/>', bloqueada || PSA.DB.ocupado)}
          </div>
        </details>
      </div>
      <h4>${_boton(tarjeta.titulo, 'tarjeta', tarjeta.id)}</h4>
      ${etiquetasHTML ? `<div class="work-badges work-card-labels" role="group" aria-label="Etiquetas">${etiquetasHTML}</div>` : ''}
      <div class="work-card-primary">
        <div class="work-badges">
          <span class="work-badge work-badge-priority">${e(prioridadNombre || 'Sin prioridad')}</span>
          ${responsablesHTML || '<span class="work-badge">Sin responsables</span>'}
        </div>
        <p class="${vencida ? 'work-overdue' : 'work-meta work-due'}">${
          !tarjeta.vencimiento ? 'Sin vencimiento' : vencida ? 'Vencida · ' :
            tarjeta.completada ? 'Vencimiento cumplido · ' :
              tarjeta.vencimiento <= fechaProxima ? 'Vence pronto · ' : 'Vence · '
        }${tarjeta.vencimiento ? e(PSA.formatFecha(tarjeta.vencimiento)) : ''}</p>
        ${tarjeta.seguimiento_pendientes ? `<button type="button" class="work-follow-up" data-accion="seguimiento-tarjeta"
          data-id="${e(tarjeta.id)}" aria-label="Seguimiento de ${e(tarjeta.titulo)}: ${tarjeta.seguimiento_pendientes} pendientes">
          ${tarjeta.seguimiento_pendientes} pendientes</button>` : ''}
      </div>
      ${(tarjeta.inicio || tarjeta.completada || tarjeta.archivada) ? `<details class="work-card-more">
        <summary>Más información</summary>
        <div class="work-card-more-content">
          ${tarjeta.inicio ? `<p class="work-meta">Inicio: ${e(PSA.formatFecha(tarjeta.inicio))}</p>` : ''}
          ${tarjeta.completada ? '<span class="work-state">Completada</span>' : ''}
          ${tarjeta.archivada ? '<span class="work-state">Archivada</span>' : ''}
        </div>
      </details>` : ''}
    </article>`;
  }

  function _indicadorEstado(tablero) {
    return `<span class="board-state board-state-${e(tablero.estado_operativo)}">
      <span class="board-state-dot" aria-hidden="true"></span>${e(PSA.Trabajo.ESTADOS_OPERATIVOS[tablero.estado_operativo])}</span>`;
  }

  function _renderDetalle() {
    const tablero = _tablero();
    $('tablero-detalle').classList.toggle('hidden', !tablero);
    if (!tablero) {
      tableroId = null;
      tarjetasSeleccionadas.clear();
      $('tablero-seleccion-movimiento').classList.add('hidden');
      $('tablero-columnas').replaceChildren();
      return;
    }
    const proyecto = PSA.DB.getProyectos().find(p => p.id === tablero.proyecto_id);
    const bloqueado = _bloqueado(tablero);
    $('tablero-proyecto').textContent = 'Proyecto: ' + (proyecto ? proyecto.nombre : 'No disponible');
    $('tablero-titulo').textContent = tablero.nombre;
    $('tablero-estado-operativo').innerHTML = _indicadorEstado(tablero);
    $('tablero-motivo-estado').hidden = tablero.estado_operativo === 'en_curso';
    $('tablero-motivo-estado').textContent = tablero.estado_operativo === 'en_curso'
      ? '' : 'Motivo: ' + tablero.motivo_estado;
    $('tablero-fechas').textContent = 'Creado: ' + PSA.formatFechaHora(tablero.created_at) +
      ' · Modificado: ' + PSA.formatFechaHora(tablero.updated_at);
    $('tablero-aviso').textContent = bloqueado
      ? 'Este tablero o su proyecto está archivado. Puede consultar sus datos; restaure el contenedor para modificarlo.'
      : 'El orden de listas y el movimiento de tarjetas son acciones distintas. Puede mover tarjetas individuales o seleccionar varias.';
    document.querySelectorAll('[data-accion="editar-tablero-actual"], [data-accion="nueva-lista"]')
      .forEach(b => { b.disabled = bloqueado || PSA.DB.ocupado; });
    const todas = PSA.Trabajo.getListas(tablero.id);
    const activas = todas.filter(l => !l.archivado);
    const mostrarArchivadas = $('tablero-ver-archivados').checked;
    const listas = todas.filter(l => mostrarArchivadas || !l.archivado);
    const tarjetas = PSA.Trabajo.getTarjetas().filter(t => t.tablero_id === tablero.id);
    _actualizarOpcionesFiltro(activas);
    const filtros = _filtrosTarjetas();
    const tarjetasBase = tarjetas.filter(t => !t.archivada && !t.lista_archivada &&
      !t.tablero_archivado && !t.proyecto_archivado);
    const rangoInvalido = filtros.plazo === 'intervalo' && filtros.desde && filtros.hasta &&
      filtros.desde > filtros.hasta;
    const coincidencias = rangoInvalido ? [] : tarjetasBase.filter(t => _coincideTarjeta(t, filtros));
    const idsVisibles = new Set(coincidencias.map(t => t.id));
    const filtrosActivos = _filtrosTarjetasActivos();
    const idsActivos = new Set(tarjetas.filter(t => !t.archivada && !t.lista_archivada &&
      !t.tablero_archivado && !t.proyecto_archivado).map(t => t.id));
    tarjetasSeleccionadas = new Set(Array.from(tarjetasSeleccionadas).filter(id => idsActivos.has(id)));
    const seleccionadas = tarjetasSeleccionadas.size;
    const seleccionadasOcultas = Array.from(tarjetasSeleccionadas).filter(id => !idsVisibles.has(id)).length;
    $('tablero-seleccion-cantidad').textContent = seleccionadas + (seleccionadas === 1 ? ' tarjeta seleccionada' : ' tarjetas seleccionadas');
    $('tablero-seleccion-ayuda').textContent = seleccionadasOcultas
      ? seleccionadasOcultas + ' seleccionada(s) están ocultas por los filtros. Confirme explícitamente si quiere incluirlas en el movimiento.'
      : seleccionadas
        ? 'Las acciones afectan únicamente a las tarjetas seleccionadas visibles.'
      : 'Seleccione tarjetas con sus casillas o con «Seleccionar etapa».';
    $('tablero-incluir-seleccion-oculta').disabled = seleccionadasOcultas === 0;
    $('tablero-resultados').textContent = coincidencias.length + ' de ' + tarjetasBase.length + ' tarjetas coinciden.';
    $('tablero-filtros-estado').textContent = rangoInvalido
      ? 'El inicio del intervalo no puede ser posterior a su fin.'
      : filtrosActivos
      ? 'Hay filtros activos. El arrastre y el reordenamiento por posición están deshabilitados para proteger las tarjetas ocultas.'
      : '';
    if (!coincidencias.length) {
      $('tablero-filtros-estado').textContent += (filtrosActivos ? ' ' : '') +
        'No hay tarjetas que coincidan. Pruebe otros criterios o limpie los filtros.';
    }
    const destinoSeleccionado = $('tablero-seleccion-destino').value;
    $('tablero-seleccion-destino').innerHTML = '<option value="">Seleccione etapa de destino</option>' +
      _opciones(activas, destinoSeleccionado, 'nombre');
    if (!activas.some(lista => lista.id === destinoSeleccionado)) $('tablero-seleccion-destino').value = '';
    $('tablero-seleccion-movimiento').classList.toggle('hidden', bloqueado);
    $('tablero-columnas').innerHTML = listas.length ? listas.map(lista => {
      const indice = activas.findIndex(l => l.id === lista.id);
      const inactiva = bloqueado || !!lista.archivado;
      const contenidoCompleto = tarjetas.filter(t => t.lista_id === lista.id && (mostrarArchivadas || !t.archivada));
      const contenido = contenidoCompleto.filter(t => _coincideTarjeta(t, filtros));
      const movibles = contenido.filter(t => !t.archivada && !inactiva);
      const tarjetasActivas = contenidoCompleto.filter(t => !t.archivada);
      return `<section class="kanban-list${lista.categoria === 'bloqueado' ? ' work-blocked' : ''}"
        data-list-id="${e(lista.id)}" data-inactive="${inactiva ? 'true' : 'false'}" aria-label="${e(lista.nombre)}">
        <header class="kanban-list-header${_claseColorLista(lista.color)}">
          <div class="kanban-list-heading">
            <h3>${e(lista.nombre)}${lista.archivado ? ' · Archivada' : ''}</h3>
            <p class="work-meta">${contenido.length} ${contenido.length === 1 ? 'tarjeta visible' : 'tarjetas visibles'}</p>
          </div>
          <details class="work-list-menu">
            <summary aria-label="Acciones de la etapa ${e(lista.nombre)}" title="Acciones de etapa">⋮</summary>
            <div class="work-list-menu-panel" aria-label="Acciones de etapa">
              ${_botonMenuEtapa('Editar etapa', 'lista', lista.id,
                '<path d="m4 20 4.2-1 10.6-10.6a2 2 0 0 0-2.8-2.8L5.4 16.2 4 20ZM14.5 7.1l2.8 2.8"/>', inactiva || PSA.DB.ocupado)}
              ${_botonMenuEtapa('Cambiar color', 'color-lista', lista.id,
                '<circle cx="12" cy="12" r="9"/><path d="M7 10h.01M10 6h.01M15 7h.01M17 11h.01M12 17c-2-2 0-4 2-3 3 2 4 0 4-2"/>', inactiva || PSA.DB.ocupado)}
              ${_botonMenuEtapa('Ordenar etapa antes', 'lista-anterior', lista.id,
                '<path d="M19 12H5m6-6-6 6 6 6"/>', inactiva || indice <= 0 || PSA.DB.ocupado)}
              ${_botonMenuEtapa('Ordenar etapa después', 'lista-siguiente', lista.id,
                '<path d="M5 12h14m-6-6 6 6-6 6"/>', inactiva || indice === activas.length - 1 || PSA.DB.ocupado)}
              ${_botonMenuEtapa('Seleccionar todas las tarjetas (' + movibles.length + ')', 'seleccionar-etapa', lista.id,
                '<rect x="3" y="3" width="14" height="14" rx="2"/><path d="m6 10 3 3 5-6m7 0v12a2 2 0 0 1-2 2H7"/>',
                inactiva || !movibles.length || PSA.DB.ocupado)}
              ${_botonMenuEtapa(lista.archivado ? 'Reactivar etapa' : 'Archivar etapa', 'archivo-lista', lista.id,
                '<path d="M4 8h16v12H4V8Zm-1-4h18v4H3V4Zm6 8h6"/>', bloqueado || PSA.DB.ocupado)}
            </div>
          </details>
        </header>
        <div class="work-cards">${contenido.map(t => _tarjetaHTML(t, inactiva)).join('') ||
          `<p class="empty kanban-list-empty">${filtrosActivos ? 'Sin coincidencias' : 'Sin tarjetas'}</p>`}</div>
        <div class="kanban-list-footer no-print">${_boton('+ Crear tarjeta', 'nueva-tarjeta', lista.id, inactiva || PSA.DB.ocupado)}</div>
      </section>`;
    }).join('') : '<p class="empty">No hay listas visibles. Cree la primera lista o active «Incluir listas y tarjetas archivadas» para restaurarlas.</p>';
    const resumenFiltros = [];
    if (filtros.texto) resumenFiltros.push('Búsqueda: «' + $('filtro-tarjetas-texto').value.trim() + '»');
    if (filtros.responsable) {
      const responsable = PSA.Trabajo.getResponsables().find(fila => fila.id === filtros.responsable);
      if (responsable) resumenFiltros.push('Responsable: ' + responsable.nombre);
    }
    if (filtros.etiqueta) {
      const etiqueta = PSA.Trabajo.getEtiquetas().find(fila => fila.id === filtros.etiqueta);
      if (etiqueta) resumenFiltros.push('Etiqueta: ' + etiqueta.nombre);
    }
    if (filtros.prioridad) resumenFiltros.push('Prioridad: ' +
      (filtros.prioridad === 'Urgente' ? 'Crítica' : filtros.prioridad));
    if (filtros.lista) {
      const lista = todas.find(fila => fila.id === filtros.lista);
      if (lista) resumenFiltros.push('Etapa: ' + lista.nombre);
    }
    if (filtros.asignacion) resumenFiltros.push('Asignación: ' +
      (filtros.asignacion === 'con' ? 'con responsables' : 'sin responsables'));
    const nombresPlazo = {
      con: 'con vencimiento', sin: 'sin vencimiento', vencidas: 'vencidas',
      hoy: 'vencen hoy', proximos7: 'vencen en los próximos 7 días',
      intervalo: 'vencen entre ' + (filtros.desde || 'cualquier fecha') + ' y ' + (filtros.hasta || 'cualquier fecha')
    };
    if (filtros.plazo) resumenFiltros.push('Plazo: ' + nombresPlazo[filtros.plazo]);
    if (filtros.plazo === 'intervalo' && (filtros.desde || filtros.hasta)) {
      resumenFiltros.push('Rango: ' + (filtros.desde || 'sin inicio') + ' – ' + (filtros.hasta || 'sin fin'));
    }
    if (filtrosActivos) {
      $('tablero-filtros-estado').textContent = (rangoInvalido
        ? 'El inicio del intervalo no puede ser posterior a su fin. '
        : '') + 'Filtros activos: ' + resumenFiltros.join(' · ') +
        '. Arrastre y reordenamiento por posición deshabilitados para proteger las tarjetas ocultas.';
      if (!coincidencias.length) $('tablero-filtros-estado').textContent +=
        ' No hay tarjetas que coincidan; pruebe otros criterios o limpie los filtros.';
    }
  }

  function _focoAccion(accion, id) {
    const control = Array.from($('tablero-columnas').querySelectorAll('[data-accion]'))
      .find(b => b.dataset.accion === accion && b.dataset.id === id);
    if (control) control.focus();
    else $('tablero-seleccion-cantidad').focus();
  }

  function _tarjetasSeleccionadas() {
    if (!tarjetasSeleccionadas.size) throw new Error('Seleccione al menos una tarjeta para mover.');
    const filas = PSA.Trabajo.getTarjetas();
    const listas = PSA.Trabajo.getListas(tableroId).filter(lista => !lista.archivado);
    const seleccion = Array.from(tarjetasSeleccionadas, id => {
      const fila = filas.find(t => t.id === id);
      if (!fila || fila.tablero_id !== tableroId || fila.archivada ||
          fila.lista_archivada || fila.tablero_archivado || fila.proyecto_archivado) {
        throw new Error('La selección contiene una tarjeta archivada o fuera del tablero actual.');
      }
      return fila;
    }).sort((a, b) => listas.findIndex(lista => lista.id === a.lista_id) -
      listas.findIndex(lista => lista.id === b.lista_id) || a.posicion - b.posicion || a.id.localeCompare(b.id));
    const filtros = _filtrosTarjetas();
    const ocultas = seleccion.filter(tarjeta => !_coincideTarjeta(tarjeta, filtros));
    if (ocultas.length && !$('tablero-incluir-seleccion-oculta').checked) {
      throw new Error('Hay ' + ocultas.length + ' tarjeta(s) seleccionada(s) ocultas por los filtros. Limpie los filtros o confirme «Incluir también las tarjetas seleccionadas que los filtros ocultan» antes de mover.');
    }
    return seleccion;
  }

  function _destinoRelativo(tarjeta, direccion, listas) {
    const indice = listas.findIndex(lista => lista.id === tarjeta.lista_id);
    const destino = indice + direccion;
    if (indice < 0 || destino < 0 || destino >= listas.length) {
      throw new Error('No existe una etapa ' + (direccion < 0 ? 'anterior' : 'siguiente') + ' para «' + tarjeta.titulo + '».');
    }
    return listas[destino].id;
  }

  async function _moverTarjeta(id, accion, boton) {
    const tarjeta = PSA.Trabajo.getTarjetas().find(t => t.id === id && t.tablero_id === tableroId);
    if (!tarjeta || tarjeta.archivada || tarjeta.lista_archivada || tarjeta.tablero_archivado ||
        tarjeta.proyecto_archivado) throw new Error('La tarjeta no está disponible para mover.');
    const listas = PSA.Trabajo.getListas(tableroId).filter(lista => !lista.archivado);
    const indice = listas.findIndex(lista => lista.id === tarjeta.lista_id);
    let destinoId;
    let posicion;
    if (accion === 'mover-tarjeta') {
      destinoId = boton.closest('.work-card').querySelector('.tarjeta-destino').value;
      if (!destinoId) throw new Error('Seleccione una etapa de destino.');
      if (!listas.some(lista => lista.id === destinoId)) throw new Error('El destino no es una etapa activa de este tablero.');
      posicion = PSA.Trabajo.getTarjetas().filter(t =>
        t.lista_id === destinoId && !t.archivada && t.id !== tarjeta.id).length;
    } else if (accion === 'tarjeta-posicion-anterior' || accion === 'tarjeta-posicion-siguiente') {
      const tarjetas = PSA.Trabajo.getTarjetas().filter(t =>
        t.lista_id === tarjeta.lista_id && !t.archivada).sort((a, b) => a.posicion - b.posicion || a.id.localeCompare(b.id));
      const posicionActual = tarjetas.findIndex(t => t.id === tarjeta.id);
      const direccion = accion === 'tarjeta-posicion-anterior' ? -1 : 1;
      posicion = posicionActual + direccion;
      if (posicionActual < 0 || posicion < 0 || posicion >= tarjetas.length) {
        throw new Error('No existe una posición ' + (direccion < 0 ? 'anterior' : 'siguiente') + ' para esta tarjeta.');
      }
      destinoId = tarjeta.lista_id;
    } else {
      destinoId = _destinoRelativo(tarjeta, accion === 'tarjeta-anterior' ? -1 : 1, listas);
      posicion = PSA.Trabajo.getTarjetas().filter(t =>
        t.lista_id === destinoId && !t.archivada && t.id !== tarjeta.id).length;
    }
    await _guardarMovimientoTarjeta(id, destinoId, posicion);
  }

  async function _guardarMovimientoTarjeta(id, destinoId, posicion) {
    const tarjeta = PSA.Trabajo.getTarjetas().find(fila => fila.id === id);
    const listas = PSA.Trabajo.getListas(tableroId).filter(lista => !lista.archivado);
    await PSA.Trabajo.moverTarjeta(id, destinoId, posicion);
    tarjetasSeleccionadas.delete(id);
    render();
    _focoAccion('tarjeta', id);
    PSA.toast(tarjeta && tarjeta.lista_id === destinoId
      ? 'Se guardó la nueva posición de la tarjeta.'
      : 'La tarjeta se movió a «' + listas.find(lista => lista.id === destinoId).nombre + '».');
  }

  function _limpiarIndicadoresArrastre() {
    $('tablero-columnas').querySelectorAll('.drop-valid, .drop-target, .drop-invalid, .drop-before, .drop-after, .drop-end, .work-dragging')
      .forEach(elemento => elemento.classList.remove(
        'drop-valid', 'drop-target', 'drop-invalid', 'drop-before', 'drop-after', 'drop-end', 'work-dragging'));
  }

  function _detenerAutoScroll() {
    if (cuadroAutoScroll !== null) cancelAnimationFrame(cuadroAutoScroll);
    cuadroAutoScroll = null;
    puntoAutoScroll = null;
    tiempoAutoScroll = null;
  }

  function _destinoAutoScroll() {
    if (!puntoAutoScroll) return null;
    const { x, y, elemento } = puntoAutoScroll;
    if (x < 0 || x > window.innerWidth || y < 0 || y > window.innerHeight) return null;
    const pagina = document.scrollingElement;
    const contenedores = [];
    for (let contenedor = elemento; contenedor && contenedor !== pagina; contenedor = contenedor.parentElement) {
      if (/^(auto|scroll)$/.test(getComputedStyle(contenedor).overflowY) &&
          contenedor.scrollHeight > contenedor.clientHeight) contenedores.push(contenedor);
    }
    if (pagina) contenedores.push(pagina);
    for (const contenedor of contenedores) {
      const rectangulo = contenedor === pagina
        ? { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth }
        : contenedor.getBoundingClientRect();
      const superior = Math.max(0, rectangulo.top);
      const inferior = Math.min(window.innerHeight, rectangulo.bottom);
      if (inferior <= superior || x < rectangulo.left || x > rectangulo.right || y < superior || y > inferior) continue;
      const margen = Math.min(80, (inferior - superior) / 3);
      const intensidad = y < superior + margen ? -(1 - (y - superior) / margen)
        : y > inferior - margen ? 1 - (inferior - y) / margen : 0;
      if ((intensidad < 0 && contenedor.scrollTop > 0) ||
          (intensidad > 0 && contenedor.scrollTop < contenedor.scrollHeight - contenedor.clientHeight - 1)) {
        return { contenedor, velocidad: intensidad * 600 };
      }
    }
    return null;
  }

  function _destinoHorizontalAutoScroll() {
    if (!puntoAutoScroll) return null;
    const { x, y } = puntoAutoScroll;
    const contenedor = $('tablero-columnas');
    if (!/^(auto|scroll)$/.test(getComputedStyle(contenedor).overflowX) ||
        contenedor.scrollWidth <= contenedor.clientWidth) return null;
    const rectangulo = contenedor.getBoundingClientRect();
    const izquierda = Math.max(0, rectangulo.left);
    const derecha = Math.min(window.innerWidth, rectangulo.right);
    const superior = Math.max(0, rectangulo.top);
    const inferior = Math.min(window.innerHeight, rectangulo.bottom);
    if (derecha <= izquierda || inferior <= superior || x < izquierda || x > derecha || y < superior || y > inferior) return null;
    const margen = Math.min(80, (derecha - izquierda) / 3);
    const intensidad = x < izquierda + margen ? -(1 - (x - izquierda) / margen)
      : x > derecha - margen ? 1 - (derecha - x) / margen : 0;
    if ((intensidad < 0 && contenedor.scrollLeft > 0) ||
        (intensidad > 0 && contenedor.scrollLeft < contenedor.scrollWidth - contenedor.clientWidth - 1)) {
      return { contenedor, velocidad: intensidad * 600 };
    }
    return null;
  }

  function _desplazamientosAutoScroll() {
    const desplazamientos = new Map();
    const vertical = _destinoAutoScroll();
    if (vertical) desplazamientos.set(vertical.contenedor, { top: vertical.velocidad, left: 0 });
    const horizontal = _destinoHorizontalAutoScroll();
    if (horizontal) {
      const desplazamiento = desplazamientos.get(horizontal.contenedor) || { top: 0, left: 0 };
      desplazamiento.left = horizontal.velocidad;
      desplazamientos.set(horizontal.contenedor, desplazamiento);
    }
    return desplazamientos;
  }

  function _avanzarAutoScroll(tiempo) {
    cuadroAutoScroll = null;
    if (!arrastre || arrastre.soltada || arrastre.guardando || document.hidden) {
      _detenerAutoScroll();
      return;
    }
    const desplazamientos = _desplazamientosAutoScroll();
    if (!desplazamientos.size) {
      _detenerAutoScroll();
      return;
    }
    const transcurrido = tiempoAutoScroll === null ? 16 : Math.min(32, Math.max(0, tiempo - tiempoAutoScroll));
    tiempoAutoScroll = tiempo;
    desplazamientos.forEach((velocidad, contenedor) => {
      contenedor.scrollBy({
        top: velocidad.top * transcurrido / 1000,
        left: velocidad.left * transcurrido / 1000,
        behavior: 'instant'
      });
    });
    cuadroAutoScroll = requestAnimationFrame(_avanzarAutoScroll);
  }

  function _actualizarAutoScroll(event) {
    if (!arrastre || arrastre.soltada || arrastre.guardando) return;
    puntoAutoScroll = {
      x: event.clientX, y: event.clientY,
      elemento: event.target instanceof Element ? event.target : document.documentElement
    };
    if (!_desplazamientosAutoScroll().size) {
      _detenerAutoScroll();
    } else if (cuadroAutoScroll === null) {
      cuadroAutoScroll = requestAnimationFrame(_avanzarAutoScroll);
    }
  }

  function _iniciarArrastre(event) {
    const controlador = event.target.closest('.work-drag-handle');
    if (!controlador) return;
    if (_filtrosTarjetasActivos()) {
      event.preventDefault();
      $('tablero-arrastre-estado').textContent =
        'Desactive todos los filtros antes de arrastrar o reordenar: las tarjetas ocultas deben conservar su posición.';
      return;
    }
    const tarjeta = controlador.closest('.work-card');
    const fila = tarjeta && PSA.Trabajo.getTarjetas().find(t =>
      t.id === tarjeta.dataset.cardId && t.tablero_id === tableroId);
    if (!fila || fila.archivada || fila.lista_archivada || fila.tablero_archivado ||
        fila.proyecto_archivado || PSA.DB.ocupado || !_tablero() || _bloqueado(_tablero())) {
      event.preventDefault();
      return;
    }
    if (!event.dataTransfer) {
      event.preventDefault();
      $('tablero-arrastre-estado').textContent = 'El navegador no permite iniciar el arrastre.';
      return;
    }
    const listas = PSA.Trabajo.getListas(tableroId);
    _detenerAutoScroll();
    arrastre = {
      id: fila.id,
      titulo: fila.titulo,
      tableroId,
      seleccionAviso: tarjetasSeleccionadas.size > 1 && tarjetasSeleccionadas.has(fila.id)
        ? ' Hay ' + tarjetasSeleccionadas.size + ' tarjetas seleccionadas, pero solo se arrastrará esta tarjeta; use la barra para mover el conjunto.'
        : ' Solo se moverá esta tarjeta.',
      posicion: Array.from(tarjeta.parentElement.querySelectorAll('.work-card[data-archived="false"]'))
        .findIndex(elemento => elemento.dataset.cardId === fila.id),
      destinos: new Map(listas.map(lista => [lista.id, lista])),
      soltada: false,
      guardando: false
    };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', fila.id);
    tarjeta.classList.add('work-dragging');
    $('tablero-columnas').querySelectorAll('.kanban-list[data-inactive="false"]')
      .forEach(lista => lista.classList.add('drop-valid'));
    $('tableros-error').textContent = '';
    $('tablero-arrastre-estado').textContent = 'Arrastrando «' + fila.titulo + '».' + arrastre.seleccionAviso;
  }

  function _calcularDestinoArrastre(event, lista, estado) {
    if (!lista || lista.dataset.inactive !== 'false' || lista.dataset.listId == null ||
        !estado.destinos.has(lista.dataset.listId) || estado.destinos.get(lista.dataset.listId).archivado) {
      return { valido: false, mensaje: 'El destino no pertenece a una etapa activa del tablero actual.' };
    }
    const tarjetas = Array.from(lista.querySelectorAll('.work-card[data-archived="false"]'))
      .filter(elemento => elemento.dataset.cardId !== estado.id);
    const tarjetaDestino = event.target.closest('.work-card');
    if (tarjetaDestino && tarjetaDestino.dataset.archived !== 'false') {
      return { valido: false, mensaje: 'No se puede insertar una tarjeta sobre una tarjeta archivada.' };
    }
    if (tarjetaDestino && tarjetaDestino.dataset.cardId === estado.id) {
      return { valido: true, destinoId: lista.dataset.listId, posicion: estado.posicion };
    }
    if (!tarjetaDestino) {
      return { valido: true, destinoId: lista.dataset.listId, posicion: tarjetas.length };
    }
    const indice = tarjetas.indexOf(tarjetaDestino);
    if (indice < 0) return { valido: false, mensaje: 'La posición de inserción ya no está disponible.' };
    const rectangulo = tarjetaDestino.getBoundingClientRect();
    const despues = event.clientY >= rectangulo.top + rectangulo.height / 2;
    return { valido: true, destinoId: lista.dataset.listId, posicion: indice + Number(despues), tarjetaDestino, despues };
  }

  function _actualizarDestinoArrastre(event) {
    if (!arrastre) return;
    const lista = event.target.closest('.kanban-list');
    if (!lista || !$('tablero-columnas').contains(lista)) return;
    const destino = _calcularDestinoArrastre(event, lista, arrastre);
    event.preventDefault();
    _limpiarIndicadoresArrastre();
    $('tablero-columnas').querySelectorAll('.kanban-list[data-inactive="false"]')
      .forEach(elemento => elemento.classList.add('drop-valid'));
    const arrastrada = Array.from($('tablero-columnas').querySelectorAll('.work-card'))
      .find(elemento => elemento.dataset.cardId === arrastre.id);
    if (arrastrada) arrastrada.classList.add('work-dragging');
    if (!destino.valido) {
      lista.classList.add('drop-invalid');
      $('tablero-arrastre-estado').textContent = destino.mensaje;
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
      return;
    }
    lista.classList.add('drop-valid', 'drop-target');
    if (destino.tarjetaDestino) {
      destino.tarjetaDestino.classList.add(destino.despues ? 'drop-after' : 'drop-before');
    } else {
      lista.querySelector('.work-cards').classList.add('drop-end');
    }
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    $('tablero-arrastre-estado').textContent = 'Soltar «' + arrastre.titulo + '» en «' +
      arrastre.destinos.get(destino.destinoId).nombre +
      '», posición ' + (destino.posicion + 1) + '.' + arrastre.seleccionAviso;
  }

  async function _confirmarArrastre(event) {
    _detenerAutoScroll();
    if (!arrastre || arrastre.guardando) return;
    const estado = arrastre;
    estado.guardando = true;
    estado.soltada = true;
    event.preventDefault();
    const lista = event.target.closest('.kanban-list');
    const destino = _calcularDestinoArrastre(event, lista, estado);
    try {
      if (PSA.DB.ocupado) throw new Error('La base de datos está ocupada; vuelva a intentar el movimiento.');
      if (estado.tableroId !== tableroId || !_tablero() || _bloqueado(_tablero())) {
        throw new Error('El tablero ya no está disponible para mover tarjetas.');
      }
      if (!destino.valido) throw new Error(destino.mensaje);
      const listas = PSA.Trabajo.getListas(tableroId);
      const listaDestino = listas.find(fila => fila.id === destino.destinoId);
      const tarjeta = PSA.Trabajo.getTarjetas().find(fila => fila.id === estado.id);
      if (!listaDestino || listaDestino.archivado || listaDestino.tablero_id !== estado.tableroId ||
          !tarjeta || tarjeta.archivada || tarjeta.lista_archivada || tarjeta.tablero_archivado ||
          tarjeta.proyecto_archivado || tarjeta.tablero_id !== estado.tableroId) {
        throw new Error('La tarjeta o la etapa de destino ya no están disponibles.');
      }
      const tarjetasDestino = PSA.Trabajo.getTarjetas().filter(fila =>
        fila.lista_id === destino.destinoId && !fila.archivada && fila.id !== estado.id);
      if (!Number.isInteger(destino.posicion) || destino.posicion < 0 || destino.posicion > tarjetasDestino.length) {
        throw new Error('La posición de destino ya no es válida.');
      }
      const origen = PSA.Trabajo.getTarjetas().filter(fila =>
        fila.lista_id === tarjeta.lista_id && !fila.archivada).sort((a, b) => a.posicion - b.posicion || a.id.localeCompare(b.id));
      const posicionActual = origen.findIndex(fila => fila.id === tarjeta.id);
      if (tarjeta.lista_id === destino.destinoId && destino.posicion === posicionActual) {
        $('tablero-arrastre-estado').textContent = 'La tarjeta ya ocupa esa posición. No se modificaron los datos.';
        return;
      }
      $('tablero-arrastre-estado').textContent = 'Guardando la posición de «' + tarjeta.titulo + '»…';
      await _guardarMovimientoTarjeta(tarjeta.id, destino.destinoId, destino.posicion);
      $('tablero-arrastre-estado').textContent = 'Se guardó la nueva posición de «' + tarjeta.titulo + '».';
    } catch (error) {
      console.error('[PSA.Tableros] Error al arrastrar tarjeta:', error);
      $('tableros-error').textContent = 'No se movió la tarjeta: ' + error.message;
      $('tablero-arrastre-estado').textContent = 'No se completó el arrastre. El tablero conserva el orden anterior.';
      PSA.toast('No se movió la tarjeta: ' + error.message, 'error');
    } finally {
      _limpiarIndicadoresArrastre();
      if (arrastre === estado) arrastre = null;
    }
  }

  function _finalizarArrastre() {
    _detenerAutoScroll();
    if (!arrastre) return;
    const estado = arrastre;
    _limpiarIndicadoresArrastre();
    if (!estado.soltada) $('tablero-arrastre-estado').textContent = 'Arrastre cancelado; no se modificaron los datos.';
    arrastre = null;
  }

  async function _moverSeleccion(accion) {
    const tarjetas = _tarjetasSeleccionadas();
    const listas = PSA.Trabajo.getListas(tableroId).filter(lista => !lista.archivado);
    let movimientos;
    if (accion === 'mover-seleccion-destino') {
      const destinoId = $('tablero-seleccion-destino').value;
      if (!destinoId) throw new Error('Seleccione una etapa de destino para las tarjetas.');
      if (!listas.some(lista => lista.id === destinoId)) throw new Error('El destino no es una etapa activa de este tablero.');
      movimientos = tarjetas.map(tarjeta => ({ id: tarjeta.id, destinoId }));
    } else {
      const direccion = accion === 'mover-seleccion-anterior' ? -1 : 1;
      movimientos = tarjetas.map(tarjeta => ({
        id: tarjeta.id, destinoId: _destinoRelativo(tarjeta, direccion, listas)
      }));
    }
    await PSA.Trabajo.moverTarjetas(movimientos);
    const cantidad = movimientos.length;
    tarjetasSeleccionadas.clear();
    render();
    $('tablero-seleccion-cantidad').focus();
    PSA.toast('Se movieron ' + cantidad + (cantidad === 1 ? ' tarjeta seleccionada.' : ' tarjetas seleccionadas.'));
  }

  function render() {
    try {
      const fichaId = origenFichaTablero?.dataset.id;
      _renderCatalogos();
      const proyectos = PSA.DB.getProyectos();
      _seleccion('tableros-proyecto', proyectos);
      const filtro = $('tableros-proyecto').value;
      const incluirArchivados = $('tableros-archivados').checked;
      const tableros = PSA.Trabajo.getTableros().filter(t =>
        (!filtro || t.proyecto_id === filtro) && (incluirArchivados || !_bloqueado(t)));
      $('tableros-catalogo').innerHTML = tableros.map(t => {
        const proyecto = proyectos.find(p => p.id === t.proyecto_id);
        const bloqueado = _bloqueado(t);
        return `<article class="board-preview">
          <div class="board-preview-heading">
          <div class="board-preview-name"><h3>${e(t.nombre)}${t.archivado ? ' · Archivado' : ''}</h3>
            <button type="button" class="board-info-button" data-accion="info-tablero" data-id="${e(t.id)}"
              aria-label="Consultar descripción de ${e(t.nombre)}" title="Consultar descripción"
              aria-controls="tablero-ficha" aria-expanded="false">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 10v6M12 7h.01"/></svg>
            </button>${_indicadorEstado(t)}</div>
          <div class="actions board-preview-actions">
            ${_botonTablero('Abrir tablero', 'abrir', t.id,
              '<path d="M3 7V5h6l2 2h10v3M3 7v13h15l3-10H7l-4 10"/>', PSA.DB.ocupado)}
            ${_botonTablero('Editar tablero', 'tablero', t.id,
              '<path d="m4 20 4.2-1 10.6-10.6a2 2 0 0 0-2.8-2.8L5.4 16.2 4 20ZM14.5 7.1l2.8 2.8"/>', bloqueado || PSA.DB.ocupado)}
            ${_botonTablero(t.archivado ? 'Restaurar tablero' : 'Archivar tablero', 'archivo-tablero', t.id,
              '<path d="M4 8h16v12H4V8Zm-1-4h18v4H3V4Zm6 8h6"/>',
              !proyecto || !!proyecto.archivado || PSA.DB.ocupado)}
          </div></div>${t.estado_operativo !== 'en_curso'
            ? `<p class="board-state-reason"><strong>Motivo:</strong> ${e(t.motivo_estado)}</p>` : ''}
          <p>Proyecto: ${e(proyecto ? proyecto.nombre : 'No disponible')}</p></article>`;
      }).join('') || '<p class="empty">No hay tableros para esta selección. Cree uno asociado a un proyecto activo o incluya los archivados.</p>';
      document.querySelector('[data-accion="nuevo-tablero"]').disabled = !proyectos.some(p => !p.archivado) || PSA.DB.ocupado;
      if (!proyectos.length) $('tableros-catalogo').innerHTML = '<p class="empty">Primero cree un proyecto en la sección Proyectos. Luego podrá asociarle un tablero.</p>';
      if (fichaId) {
        const nuevoOrigen = Array.from($('tableros-catalogo').querySelectorAll('[data-accion="info-tablero"]'))
          .find(boton => boton.dataset.id === fichaId);
        if (nuevoOrigen && $('v-tableros').classList.contains('active')) _abrirFichaTablero(nuevoOrigen, false);
        else _cerrarFichaTablero();
      }
      $('tableros-error').textContent = '';
      _renderDetalle();
    } catch (error) {
      console.error('[PSA.Tableros] Error al consultar:', error);
      $('tableros-error').textContent = 'No se pudieron consultar los tableros: ' + error.message;
    }
  }

  function abrirProyecto(id) {
    if (PSA.DB.ocupado) return;
    if (!PSA.DB.getProyectos().some(p => p.id === id)) { PSA.toast('El proyecto ya no existe.', 'error'); return; }
    render();
    $('tableros-proyecto').value = id;
    tarjetasSeleccionadas.clear();
    tableroId = null;
    render();
    PSA.cambiarTab('v-tableros', 'v-tableros');
    $('tableros-proyecto').focus();
  }

  function abrirTablero(id) {
    const tablero = PSA.Trabajo.getTableros().find(fila => fila.id === id);
    if (!tablero) throw new Error('El tablero ya no existe.');
    abrirProyecto(tablero.proyecto_id);
    const boton = Array.from(document.querySelectorAll('[data-accion="abrir"]'))
      .find(elemento => elemento.dataset.id === id);
    if (!boton) throw new Error('No se pudo abrir el tablero seleccionado.');
    boton.click();
  }

  function crearTablero() {
    PSA.cambiarTab('v-tableros', 'v-tableros');
    render();
    const boton = document.querySelector('[data-accion="nuevo-tablero"]');
    if (!boton || boton.disabled) return false;
    boton.click();
    return true;
  }

  function crearTarjetaEnLista(id) {
    if (PSA.DB.ocupado) throw new Error('La base de datos está ocupada.');
    let contexto;
    for (const tablero of PSA.Trabajo.getTableros()) {
      const lista = PSA.Trabajo.getListas(tablero.id).find(fila => fila.id === id);
      if (lista) {
        contexto = { tablero, lista, proyecto: PSA.DB.getProyectos().find(fila => fila.id === tablero.proyecto_id) };
        break;
      }
    }
    if (!contexto || !contexto.proyecto || contexto.proyecto.archivado ||
        contexto.tablero.archivado || contexto.lista.archivado) {
      throw new Error('La etapa seleccionada ya no está disponible.');
    }
    tableroId = contexto.tablero.id;
    tarjetasSeleccionadas.clear();
    render();
    PSA.cambiarTab('v-tableros', 'v-tableros');
    editar('tarjeta', null, contexto.lista.id);
  }

  function abrirTarjeta(id) {
    const tarjeta = PSA.Trabajo.getTarjetas().find(fila => fila.id === id);
    if (!tarjeta) throw new Error('La tarjeta ya no existe.');
    tableroId = tarjeta.tablero_id;
    tarjetasSeleccionadas.clear();
    render();
    PSA.cambiarTab('v-tableros', 'v-tableros');
    _renderDetalle();
    editar('tarjeta', id);
  }

  function _instantanea() {
    return JSON.stringify(Array.from(new FormData($('trabajo-form')).entries()));
  }

  function cerrar(forzar = false) {
    if (PSA.DB.ocupado && !forzar) return;
    if (!forzar && formularioInicial !== _instantanea() && !confirm('¿Descartar los cambios sin guardar?')) return;
    dialog().close();
    editor = null;
    if (origenFoco && origenFoco.isConnected) origenFoco.focus();
    else if (!$('tablero-detalle').classList.contains('hidden')) $('tablero-titulo').focus();
    else document.querySelector('[data-accion="nuevo-tablero"]').focus();
  }

  function _campo(nombre, etiqueta, valor = '', atributos = '', tipo = 'text') {
    return `<label class="${tipo === 'textarea' ? 'full' : ''}">${etiqueta}${tipo === 'textarea'
      ? `<textarea name="${nombre}" maxlength="10000" rows="3" ${atributos}>${e(valor)}</textarea>`
      : `<input name="${nombre}" type="${tipo}" value="${e(valor)}" ${atributos}>`}</label>`;
  }

  function editar(tipo, id, padreId) {
    if (PSA.DB.ocupado || dialog().open) return;
    try {
      const tablero = _tablero();
      let fila;
      let campos;
      let contexto;
      let soloLectura = false;
      if (tipo === 'tablero') {
        fila = id ? PSA.Trabajo.getTableros().find(t => t.id === id) : {};
        if (!fila) throw new Error('El tablero ya no existe.');
        const proyectos = PSA.DB.getProyectos().filter(p => !p.archivado || p.id === fila.proyecto_id);
        if (!proyectos.some(p => !p.archivado)) throw new Error('Primero cree o restaure un proyecto.');
        soloLectura = !!id && _bloqueado(fila);
        const proyectoId = fila.proyecto_id || $('tableros-proyecto').value;
        campos = `<label>Proyecto<select name="proyecto_id" required${id ? ' disabled' : ''}>
          <option value="">Seleccione un proyecto</option>${_opciones(proyectos, proyectoId)}</select></label>` +
          _campo('nombre', 'Nombre', fila.nombre, 'required maxlength="200"') +
          _campo('descripcion', 'Descripción', fila.descripcion, '', 'textarea') +
          `<label>Estado operativo<select name="estado_operativo" required>${Object.entries(PSA.Trabajo.ESTADOS_OPERATIVOS)
            .map(([valor, nombre]) => `<option value="${valor}"${valor === (fila.estado_operativo || 'en_curso') ? ' selected' : ''}>${nombre}</option>`).join('')}</select></label>` +
          _campo('motivo_estado', 'Motivo del estado', fila.motivo_estado, '', 'textarea');
        contexto = 'El tablero se asociará a un proyecto real. Su proyecto no puede cambiarse al editar.';
      } else if (tipo === 'lista') {
        if (!tablero) throw new Error('Abra primero un tablero.');
        fila = id ? PSA.Trabajo.getListas(tablero.id).find(l => l.id === id) : { tablero_id: tablero.id };
        if (!fila) throw new Error('La lista ya no existe.');
        soloLectura = _bloqueado(tablero) || !!fila.archivado;
        const tieneTarjetas = !!id && PSA.Trabajo.getTarjetas().some(t => t.lista_id === id);
        campos = _campo('nombre', 'Nombre', fila.nombre, 'required maxlength="120"') +
          `<label>Categoría funcional<select name="categoria"${tieneTarjetas ? ' disabled' : ''}>${Object.entries(CATEGORIAS)
            .map(([valor, nombre]) => `<option value="${valor}"${valor === fila.categoria ? ' selected' : ''}>${nombre}</option>`).join('')}</select></label>`;
        contexto = 'Tablero: ' + tablero.nombre + '. El nombre es libre; la categoría no cambia al renombrar.' +
          (tieneTarjetas ? ' La categoría no se modifica mientras existan tarjetas.' : '');
      } else if (tipo === 'color-lista') {
        if (!tablero) throw new Error('Abra primero un tablero.');
        fila = PSA.Trabajo.getListas(tablero.id).find(l => l.id === id);
        if (!fila) throw new Error('La lista ya no existe.');
        soloLectura = _bloqueado(tablero) || !!fila.archivado;
        campos = _campo('color', 'Color del encabezado', fila.color || '#476581', '', 'color') +
          `<label class="check-label"><input name="predeterminado" type="checkbox"${fila.color ? '' : ' checked'}>Usar color predeterminado</label>`;
        contexto = 'Etapa: ' + fila.nombre + '. Desmarque la opción predeterminada para aplicar el color elegido.';
      } else if (tipo === 'responsable') {
        fila = id ? PSA.Trabajo.getResponsables().find(r => r.id === id) : {};
        if (!fila) throw new Error('El responsable ya no existe.');
        campos = _campo('nombre', 'Nombre', fila.nombre, 'required maxlength="120"');
        contexto = 'Responsable local; desactivarlo conserva las asignaciones históricas.';
      } else if (tipo === 'etiqueta') {
        fila = id ? PSA.Trabajo.getEtiquetas().find(etiqueta => etiqueta.id === id) : {};
        if (!fila) throw new Error('La etiqueta ya no existe.');
        campos = _campo('nombre', 'Nombre', fila.nombre, 'required maxlength="60"') +
          _campo('color', 'Color', fila.color || '#476581', 'required pattern="#[0-9a-fA-F]{6}" title="Formato hexadecimal #RRGGBB"', 'color');
        contexto = 'Las etiquetas inactivas se conservan en sus tarjetas y pueden reactivarse.';
      } else {
        if (!tablero) throw new Error('Abra primero un tablero.');
        fila = id ? PSA.Trabajo.getTarjetas().find(t => t.id === id && t.tablero_id === tablero.id) : { lista_id: padreId };
        if (!fila) throw new Error('La tarjeta ya no existe.');
        const lista = PSA.Trabajo.getListas(tablero.id).find(l => l.id === fila.lista_id);
        if (!lista) throw new Error('La lista ya no existe.');
        soloLectura = _bloqueado(tablero) || !!lista.archivado || !!fila.archivada;
        const asignados = (fila.responsables || []).map(r => r.id);
        const responsables = PSA.Trabajo.getResponsables().filter(r => !r.archivado || asignados.includes(r.id));
        const etiquetasAsignadas = (fila.etiquetas || []).map(etiqueta => etiqueta.id);
        const etiquetas = PSA.Trabajo.getEtiquetas().filter(etiqueta =>
          !etiqueta.archivado || etiquetasAsignadas.includes(etiqueta.id));
        campos = _campo('titulo', 'Título', fila.titulo, 'required maxlength="200"') +
          _campo('descripcion', 'Descripción', fila.descripcion, '', 'textarea') +
          `<label class="full">Responsables<select name="responsables" multiple size="4" aria-describedby="asignaciones-ayuda">
            ${responsables.map(r => `<option value="${e(r.id)}"${asignados.includes(r.id) ? ' selected' : ''}>${e(r.nombre)}${r.archivado ? ' · Inactivo (asignado)' : ''}</option>`).join('')}
          </select></label><input type="hidden" name="responsable_id" value="${e(asignados[0] || '')}">
          <label class="full">Etiquetas<select name="etiquetas" multiple size="4" aria-describedby="asignaciones-ayuda">
            ${etiquetas.map(etiqueta => `<option value="${e(etiqueta.id)}"${etiquetasAsignadas.includes(etiqueta.id) ? ' selected' : ''}>${e(etiqueta.nombre)}${etiqueta.archivado ? ' · Inactiva (asignada)' : ''}</option>`).join('')}
          </select></label><p id="asignaciones-ayuda" class="work-meta full">Use Ctrl (Windows/Linux) o Command (macOS) para seleccionar varias opciones. Las asignaciones inactivas existentes se conservan.</p>` +
          `<label>Prioridad<select name="prioridad">${PSA.Trabajo.PRIORIDADES.map(p =>
            `<option value="${p === 'Crítica' ? 'Urgente' : p}"${(p === 'Crítica' ? 'Urgente' : p) === (fila.prioridad || 'Media') ? ' selected' : ''}>${p}</option>`).join('')}</select></label>` +
          _campo('inicio', 'Fecha de inicio', fila.inicio, 'min="1000-01-01" max="9999-12-31"', 'date') +
          _campo('vencimiento', 'Vencimiento', fila.vencimiento, 'min="1000-01-01" max="9999-12-31"', 'date') +
          _campo('observaciones', 'Observaciones', fila.observaciones, '', 'textarea') +
          `<label class="check-label"><input name="completada" type="checkbox"${(id ? fila.completada : lista.categoria === 'completado') ? ' checked' : ''}>Completada</label>`;
        contexto = 'Tablero: ' + tablero.nombre + ' · Lista: ' + lista.nombre +
          '. Puede asignar varios responsables y etiquetas.';
      }
      editor = { tipo, fila, soloLectura };
      origenFoco = document.activeElement;
      const nombres = { responsable: 'responsable', etiqueta: 'etiqueta', tablero: 'tablero', lista: 'lista', tarjeta: 'tarjeta', 'color-lista': 'color de etapa' };
      $('trabajo-dialog-titulo').textContent = (soloLectura ? 'Consultar ' : id ? 'Editar ' : 'Crear ') + nombres[tipo];
      $('trabajo-dialog-contexto').textContent = contexto + (soloLectura ? ' Elemento archivado: solo lectura. Restaure sus contenedores y el elemento para editar.' : '');
      $('trabajo-dialog-campos').innerHTML = campos;
      $('trabajo-dialog-error').textContent = '';
      $('trabajo-dialog-estado').textContent = '';
      _actualizarMotivoEstado();
      actualizarEstado();
      formularioInicial = _instantanea();
      dialog().showModal();
    } catch (error) {
      console.error('[PSA.Tableros] Error al abrir editor:', error);
      PSA.toast(error.message, 'error');
    }
  }

  function _actualizarMotivoEstado() {
    if (!editor || editor.tipo !== 'tablero') return;
    const form = $('trabajo-form');
    const motivo = form.elements.namedItem('motivo_estado');
    const requerido = form.elements.namedItem('estado_operativo').value !== 'en_curso';
    motivo.closest('label').hidden = !requerido;
    motivo.required = requerido;
  }

  function actualizarEstado() {
    if (!editor) return;
    const bloqueado = PSA.DB.ocupado || editor.soloLectura;
    dialog().querySelectorAll('input, textarea, select, button').forEach(control => {
      if (!control.dataset.bloqueoOriginal) control.dataset.bloqueoOriginal = control.disabled ? 'si' : 'no';
      control.disabled = control.id === 'trabajo-dialog-cancelar' ? PSA.DB.ocupado
        : bloqueado || control.dataset.bloqueoOriginal === 'si';
    });
    $('trabajo-dialog-estado').textContent = PSA.DB.ocupado ? 'Guardando… No cierre esta ventana.' : '';
  }

  async function guardar(event) {
    event.preventDefault();
    if (!editor || editor.soloLectura || PSA.DB.ocupado) return;
    if (!$('trabajo-form').reportValidity()) return;
    $('trabajo-dialog-error').textContent = '';
    const formulario = new FormData($('trabajo-form'));
    const datos = Object.fromEntries(formulario);
    const { tipo, fila } = editor;
    const entidad = tipo === 'color-lista' ? 'el color de etapa' : (tipo === 'tablero' ? 'el ' : 'la ') + tipo;
    const entrada = { ...datos };
    if (fila.id) entrada.id = fila.id;
    if (tipo === 'tablero' && fila.id) entrada.proyecto_id = fila.proyecto_id;
    if (tipo === 'lista') {
      entrada.tablero_id = fila.tablero_id;
      entrada.categoria = datos.categoria || fila.categoria;
    }
    if (tipo === 'color-lista') entrada.color = datos.predeterminado ? '' : datos.color;
    if (tipo === 'tarjeta') {
      entrada.lista_id = fila.lista_id;
      entrada.responsables = formulario.getAll('responsables').filter(Boolean);
      if (!entrada.responsables.length && datos.responsable_id) entrada.responsables = [datos.responsable_id];
      entrada.etiquetas = formulario.getAll('etiquetas').filter(Boolean);
      entrada.completada = datos.completada ? 1 : 0;
    }
    try {
      const metodos = { tablero: 'guardarTablero', lista: 'guardarLista', tarjeta: 'guardarTarjeta',
        responsable: 'guardarResponsable', etiqueta: 'guardarEtiqueta', 'color-lista': 'guardarLista' };
      const id = await PSA.Trabajo[metodos[tipo]](entrada);
      if (tipo === 'tablero') tableroId = id;
      cerrar(true);
      PSA.renderTodo();
      if (tipo === 'responsable' || tipo === 'etiqueta') {
        const boton = document.querySelector(`[data-accion="${tipo === 'responsable' ? 'nuevo-responsable' : 'nueva-etiqueta'}"]`);
        if (boton) boton.focus();
      } else $('tablero-titulo').focus();
      PSA.toast('Se guardó ' + entidad + ' correctamente.');
    } catch (error) {
      console.error('[PSA.Tableros] Error al guardar:', error);
      $('trabajo-dialog-error').textContent = 'No se guardó: ' + error.message;
      PSA.toast('No se guardó ' + entidad + ': ' + error.message, 'error');
    }
  }

  async function _archivar(tipo, id) {
    const filas = tipo === 'tablero' ? PSA.Trabajo.getTableros()
      : tipo === 'lista' ? PSA.Trabajo.getListas(tableroId)
        : tipo === 'tarjeta' ? PSA.Trabajo.getTarjetas()
          : tipo === 'responsable' ? PSA.Trabajo.getResponsables() : PSA.Trabajo.getEtiquetas();
    const fila = filas.find(f => f.id === id);
    if (!fila) throw new Error('El elemento ya no existe.');
    const archivado = tipo === 'tarjeta' ? fila.archivada : fila.archivado;
    if (!archivado) {
      const desactivarCatalogo = tipo === 'responsable' || tipo === 'etiqueta';
      const confirmacion = desactivarCatalogo
        ? '¿Desactivar «' + fila.nombre + '»? Se conservarán las asignaciones históricas; no estará disponible para nuevas tarjetas.'
        : '¿Archivar ' + (fila.nombre || fila.titulo) +
          '? Su contenido dejará de aparecer entre los elementos activos. Puede restaurarlo desde «Incluir archivados».';
      if (!confirm(confirmacion)) return;
    }
    await PSA.Trabajo.archivar(tipo, id, !archivado);
    PSA.renderTodo();
    if (tipo === 'tablero') $('tableros-proyecto').focus();
    else if (tipo === 'responsable') $('buscar-responsables').focus();
    else if (tipo === 'etiqueta') $('buscar-etiquetas').focus();
    else $('tablero-titulo').focus();
    PSA.toast(archivado ? 'Elemento reactivado o restaurado.' : 'Elemento desactivado o archivado.');
  }

  async function _accion(event) {
    const boton = event.target.closest('button[data-accion]');
    if (!boton || boton.disabled || PSA.DB.ocupado) return;
    const accion = boton.dataset.accion;
    const id = boton.dataset.id;
    const menu = boton.closest('.work-card-menu, .work-list-menu');
    if (accion === 'mostrar-destino') {
      const panel = boton.closest('.work-card').querySelector('.work-card-specific-destination');
      if (panel) {
        panel.hidden = false;
        panel.querySelector('select')?.focus();
      }
      return;
    }
    if (menu) {
      menu.open = false;
      const panelDestino = menu.querySelector('.work-card-specific-destination');
      if (panelDestino) panelDestino.hidden = true;
    }
    $('tableros-error').textContent = '';
    try {
      if (accion === 'abrir') {
        _cerrarFichaTablero();
        if (tableroId !== id) tarjetasSeleccionadas.clear();
        tableroId = id;
        _renderDetalle();
        _abrirSeccionAcordeon('tableros');
        $('tablero-titulo').focus();
      } else if (accion === 'nuevo-tablero') editar('tablero');
      else if (accion === 'tablero') editar('tablero', id);
      else if (accion === 'editar-tablero-actual') editar('tablero', tableroId);
      else if (accion === 'reporte-semanal') PSA.ReporteTablero.abrir(tableroId);
      else if (accion === 'nuevo-responsable') editar('responsable');
      else if (accion === 'responsable') editar('responsable', id);
      else if (accion === 'nueva-etiqueta') editar('etiqueta');
      else if (accion === 'etiqueta') editar('etiqueta', id);
      else if (accion === 'nueva-lista') editar('lista');
      else if (accion === 'lista') editar('lista', id);
      else if (accion === 'color-lista') editar('color-lista', id);
      else if (accion === 'info-tablero') _abrirFichaTablero(boton);
      else if (accion === 'nueva-tarjeta') editar('tarjeta', null, id);
      else if (accion === 'tarjeta') editar('tarjeta', id);
      else if (accion === 'historial-tarjeta') PSA.Seguimiento.abrir(id, 'historial');
      else if (accion === 'seguimiento-tarjeta') PSA.Seguimiento.abrir(id, 'registros');
      else if (accion.startsWith('archivo-')) await _archivar(accion.slice(8), id);
      else if (accion === 'limpiar-filtros-tarjetas') {
        ['filtro-tarjetas-texto', 'filtro-tarjetas-responsable', 'filtro-tarjetas-etiqueta',
          'filtro-tarjetas-prioridad', 'filtro-tarjetas-lista', 'filtro-tarjetas-asignacion',
          'filtro-tarjetas-plazo', 'filtro-fechas-desde', 'filtro-fechas-hasta']
          .forEach(control => { $(control).value = ''; });
        $('filtro-fechas-desde').disabled = true;
        $('filtro-fechas-hasta').disabled = true;
        $('tablero-incluir-seleccion-oculta').checked = false;
        render();
      }
      else if (accion === 'tarjeta-anterior' || accion === 'tarjeta-siguiente' ||
          accion === 'tarjeta-posicion-anterior' || accion === 'tarjeta-posicion-siguiente' ||
          accion === 'mover-tarjeta') {
        await _moverTarjeta(id, accion, boton);
      } else if (accion.startsWith('mover-seleccion-')) {
        await _moverSeleccion(accion);
      } else if (accion === 'cancelar-seleccion') {
        tarjetasSeleccionadas.clear();
        render();
        $('tablero-seleccion-cantidad').focus();
        PSA.toast('Selección de tarjetas cancelada.');
      } else if (accion === 'seleccionar-etapa') {
        const filtros = _filtrosTarjetas();
        PSA.Trabajo.getTarjetas().filter(t => t.lista_id === id && !t.archivada && _coincideTarjeta(t, filtros)).forEach(t =>
          tarjetasSeleccionadas.add(t.id));
        _renderDetalle();
        const resumenEtapa = $('tablero-columnas').querySelector(
          `.kanban-list[data-list-id="${CSS.escape(id)}"] .work-list-menu > summary`
        );
        if (resumenEtapa) resumenEtapa.focus();
      }
      else if (accion === 'lista-anterior' || accion === 'lista-siguiente') {
        const ids = PSA.Trabajo.getListas(tableroId).filter(l => !l.archivado).map(l => l.id);
        const indice = ids.indexOf(id);
        const destino = indice + (accion === 'lista-anterior' ? -1 : 1);
        if (indice < 0 || destino < 0 || destino >= ids.length) throw new Error('No se puede mover la lista a esa posición.');
        [ids[indice], ids[destino]] = [ids[destino], ids[indice]];
        await PSA.Trabajo.reordenarListas(tableroId, ids);
        render();
        const equivalente = $('tablero-columnas').querySelector(
          `.kanban-list[data-list-id="${CSS.escape(id)}"] .work-list-menu > summary`
        );
        if (equivalente) equivalente.focus();
        PSA.toast('Orden de listas guardado.');
      }
    } catch (error) {
      console.error('[PSA.Tableros] Error en operación:', error);
      $('tableros-error').textContent = error.message;
      PSA.toast(error.message, 'error');
    }
  }

  function reiniciar() {
    _cerrarFichaTablero();
    if (dialog().open) cerrar(true);
    tableroId = null;
    $('tableros-proyecto').value = '';
    $('tableros-archivados').checked = false;
    $('tablero-ver-archivados').checked = false;
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('tablero-ficha-cerrar').addEventListener('click', () => _cerrarFichaTablero(true));
    document.addEventListener('click', event => {
      if ($('tablero-ficha').hidden || $('tablero-ficha').contains(event.target) ||
          event.target.closest('[data-accion="info-tablero"]') || document.querySelector('dialog[open]')) return;
      _cerrarFichaTablero();
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || $('tablero-ficha').hidden || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      _cerrarFichaTablero(true);
    });
    document.addEventListener('scroll', event => {
      if (origenFichaTablero && !$('tablero-ficha').contains(event.target))
        PSA.FichaInformativa.posicionar($('tablero-ficha'), origenFichaTablero);
    }, true);
    window.addEventListener('resize', () => {
      if (origenFichaTablero) PSA.FichaInformativa.posicionar($('tablero-ficha'), origenFichaTablero);
    });
    new MutationObserver(() => {
      if (!$('v-tableros').classList.contains('active')) _cerrarFichaTablero();
    }).observe($('v-tableros'), { attributes: true, attributeFilter: ['class'] });
    $('v-tableros').addEventListener('click', _accion);
    _abrirSeccionAcordeon(seccionAcordeonAbierta);
    $('v-tableros').addEventListener('click', event => {
      const disparador = event.target.closest('[data-board-accordion-trigger]');
      if (disparador) _abrirSeccionAcordeon(disparador.dataset.boardAccordionTrigger);
    });
    document.addEventListener('click', event => {
      document.querySelectorAll('.work-card-menu[open], .work-list-menu[open]').forEach(menu => {
        if (!menu.contains(event.target)) {
          menu.open = false;
          const panel = menu.querySelector('.work-card-specific-destination');
          if (panel) panel.hidden = true;
        }
      });
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (arrastre && !arrastre.soltada) _finalizarArrastre();
      const menu = document.querySelector('.work-card-menu[open], .work-list-menu[open]');
      if (!menu) return;
      const resumen = menu.querySelector('summary');
      menu.open = false;
      const panel = menu.querySelector('.work-card-specific-destination');
      if (panel) panel.hidden = true;
      resumen?.focus();
      event.stopPropagation();
    });
    $('tablero-columnas').addEventListener('dragstart', _iniciarArrastre);
    $('tablero-columnas').addEventListener('dragenter', _actualizarDestinoArrastre);
    $('tablero-columnas').addEventListener('dragover', _actualizarDestinoArrastre);
    $('tablero-columnas').addEventListener('drop', _confirmarArrastre);
    $('tablero-columnas').addEventListener('dragend', _finalizarArrastre);
    document.addEventListener('dragover', _actualizarAutoScroll, true);
    document.addEventListener('drop', _detenerAutoScroll, true);
    document.addEventListener('dragend', _finalizarArrastre);
    document.addEventListener('dragleave', event => {
      if (event.clientX <= 0 || event.clientX >= window.innerWidth ||
          event.clientY <= 0 || event.clientY >= window.innerHeight) _detenerAutoScroll();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) _finalizarArrastre();
    });
    window.addEventListener('blur', _finalizarArrastre);
    $('tablero-columnas').addEventListener('dragleave', event => {
      const lista = event.target.closest('.kanban-list');
      if (lista && !lista.contains(event.relatedTarget)) lista.classList.remove('drop-target', 'drop-invalid');
    });
    $('tableros-proyecto').addEventListener('change', () => { tableroId = null; render(); });
    $('tableros-archivados').addEventListener('change', () => { tableroId = null; render(); });
    $('tablero-ver-archivados').addEventListener('change', render);
    $('v-tableros').addEventListener('change', event => {
      const checkbox = event.target.closest('.tarjeta-seleccion');
      if (checkbox) {
        if (checkbox.checked) tarjetasSeleccionadas.add(checkbox.dataset.id);
        else tarjetasSeleccionadas.delete(checkbox.dataset.id);
        _renderDetalle();
        const equivalente = Array.from($('tablero-columnas').querySelectorAll('.tarjeta-seleccion'))
          .find(control => control.dataset.id === checkbox.dataset.id);
        if (equivalente) equivalente.focus();
        return;
      }
      if (event.target.id === 'tablero-incluir-seleccion-oculta') {
        _renderDetalle();
        return;
      }
    });
    ['filtro-tarjetas-texto', 'filtro-tarjetas-responsable', 'filtro-tarjetas-etiqueta',
      'filtro-tarjetas-prioridad', 'filtro-tarjetas-lista', 'filtro-tarjetas-asignacion',
      'filtro-tarjetas-plazo', 'filtro-fechas-desde', 'filtro-fechas-hasta']
      .forEach(id => $(id).addEventListener(id === 'filtro-tarjetas-texto' ? 'input' : 'change', () => {
        $('tablero-incluir-seleccion-oculta').checked = false;
        const intervalo = $('filtro-tarjetas-plazo').value === 'intervalo';
        if (id === 'filtro-tarjetas-plazo' && !intervalo) {
          $('filtro-fechas-desde').value = '';
          $('filtro-fechas-hasta').value = '';
        }
        $('filtro-fechas-desde').disabled = !intervalo;
        $('filtro-fechas-hasta').disabled = !intervalo;
        render();
      }));
    $('buscar-responsables').addEventListener('input', render);
    $('buscar-etiquetas').addEventListener('input', render);
    $('ver-responsables-inactivos').addEventListener('change', render);
    $('ver-etiquetas-inactivas').addEventListener('change', render);
    $('trabajo-form').addEventListener('change', event => {
      if (event.target.name === 'estado_operativo') _actualizarMotivoEstado();
      if (editor?.tipo === 'color-lista' && event.target.name === 'color') {
        $('trabajo-form').elements.namedItem('predeterminado').checked = false;
        return;
      }
      if (event.target.name !== 'responsables') return;
      const seleccionados = Array.from(event.target.selectedOptions, opcion => opcion.value);
      $('trabajo-form').elements.namedItem('responsable_id').value = seleccionados[0] || '';
    });
    $('trabajo-form').addEventListener('submit', guardar);
    $('trabajo-dialog-cancelar').addEventListener('click', () => cerrar());
    dialog().addEventListener('cancel', event => { event.preventDefault(); cerrar(); });
    dialog().addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
  });

  PSA.Tableros = {
    render, abrirProyecto, abrirTablero, crearTablero, crearTarjetaEnLista,
    abrirTarjeta, reiniciar, actualizarEstado,
    get editorAbierto() { return dialog().open; }
  };
})();
