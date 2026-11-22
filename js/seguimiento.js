'use strict';

(function () {
  const PSA = window.PSA;
  const $ = id => document.getElementById(id);
  const e = valor => PSA.escapeHtml(valor);
  const dialogo = () => $('seguimiento-dialog');
  const formulario = () => $('seguimiento-form');
  const campo = nombre => formulario().elements.namedItem(nombre);
  const TIPOS = { Solicitud: 'solicitud', 'Tarea pendiente': 'tarea', Realizado: 'realizado', Novedad: 'novedad' };
  const ESTADOS = { Pendiente: 'pendiente', 'En curso': 'curso', Realizado: 'realizado', Cancelado: 'cancelado' };
  let tarjetaId = '';
  let editor = null;
  let inicial = '';
  let operando = false;
  let confirmacion = null;
  let origen = null;
  let registrosMostrados = 0;
  let cursorActividad = null;
  const registros = new Map();

  function _tarjeta() {
    return PSA.Trabajo.getTarjetas().find(tarjeta => tarjeta.id === tarjetaId);
  }

  function _soloLectura() {
    const tarjeta = _tarjeta();
    return !tarjeta || tarjeta.archivada || tarjeta.lista_archivada || tarjeta.tablero_archivado || tarjeta.proyecto_archivado;
  }

  function _bloqueado() {
    return operando || PSA.DB.ocupado || !PSA.DB.tieneArchivo;
  }

  function _actualizarControles() {
    if (!dialogo().open) return;
    const bloqueado = _bloqueado();
    const lectura = _soloLectura();
    $('seguimiento-cerrar').disabled = bloqueado;
    $('seguimiento-nuevo').disabled = bloqueado || lectura || !!editor || !!confirmacion;
    $('seguimiento-campos').disabled = bloqueado || lectura;
    $('seguimiento-guardar').disabled = bloqueado || lectura;
    $('seguimiento-cancelar-form').disabled = bloqueado;
    $('seguimiento-confirmar').disabled = bloqueado;
    $('seguimiento-no-confirmar').disabled = bloqueado;
    dialogo().querySelectorAll('[data-seguimiento-editar], [data-seguimiento-eliminar]').forEach(boton => {
      boton.disabled = bloqueado || lectura || !!editor || !!confirmacion;
    });
    $('seguimiento-aviso').textContent = lectura ? 'Tarjeta o contenedor archivado: seguimiento en solo lectura.' : '';
  }

  function _fechaHora(valor) {
    return new Date(valor).toLocaleString('es-AR');
  }

  function _renderRegistros(anexar = false) {
    const filas = PSA.Trabajo.getSeguimiento(tarjetaId, { limite: 50, desde: anexar ? registrosMostrados : 0 });
    if (!anexar) registros.clear();
    filas.forEach(fila => registros.set(fila.id, fila));
    const html = filas.map(fila => `<li class="seguimiento-registro" data-seguimiento-id="${e(fila.id)}">
      <div class="seguimiento-registro-heading"><time datetime="${e(fila.fecha)}">${e(PSA.formatFecha(fila.fecha))}</time>
        <span class="seguimiento-badge seguimiento-tipo-${TIPOS[fila.tipo]}">${e(fila.tipo)}</span>
        <span class="seguimiento-badge seguimiento-estado-${ESTADOS[fila.estado]}">${e(fila.estado)}</span></div>
      <p class="preserve-text">${e(fila.descripcion)}</p>
      ${fila.vencimiento ? `<p class="work-meta">Vencimiento: ${e(PSA.formatFecha(fila.vencimiento))}</p>` : ''}
      <p class="work-meta">Creado: ${e(_fechaHora(fila.created_at))}${fila.updated_at !== fila.created_at
        ? ' · Última modificación: ' + e(_fechaHora(fila.updated_at)) : ''}</p>
      <div class="actions">
        <button type="button" class="btn btn-ghost btn-sm" data-seguimiento-editar="${e(fila.id)}">Editar registro</button>
        <button type="button" class="btn btn-ghost btn-sm" data-seguimiento-eliminar="${e(fila.id)}">Eliminar registro</button>
      </div></li>`).join('');
    if (anexar) $('seguimiento-lista').insertAdjacentHTML('beforeend', html);
    else $('seguimiento-lista').innerHTML = html || '<li class="empty">No hay registros de seguimiento.</li>';
    registrosMostrados = (anexar ? registrosMostrados : 0) + filas.length;
    $('seguimiento-mas').hidden = filas.length < 50;
  }

  function _cambiosEvento(evento) {
    let datos;
    try { datos = JSON.parse(evento.detalle); } catch { return ''; }
    if (!datos) return '';
    if (!evento.tipo.startsWith('seguimiento_')) {
      if (!Object.hasOwn(datos, 'anterior') || !Object.hasOwn(datos, 'actual')) return '';
      const mostrar = valor => typeof valor === 'string' ? valor : JSON.stringify(valor);
      return `<div class="seguimiento-cambio"><p class="preserve-text">Anterior: ${e(mostrar(datos.anterior))}</p>
        <p class="preserve-text">Nuevo: ${e(mostrar(datos.actual))}</p></div>`;
    }
    const campos = { fecha: 'Fecha', tipo: 'Tipo', descripcion: 'Descripción', estado: 'Estado', vencimiento: 'Vencimiento' };
    const cambios = Object.keys(campos).filter(nombre =>
      datos.anterior?.[nombre] !== datos.actual?.[nombre]);
    return cambios.map(nombre => `<div class="seguimiento-cambio"><strong>${campos[nombre]}</strong>
      ${datos.anterior ? `<p class="preserve-text">Anterior: ${e(datos.anterior[nombre] || 'Sin valor')}</p>` : ''}
      ${datos.actual ? `<p class="preserve-text">Nuevo: ${e(datos.actual[nombre] || 'Sin valor')}</p>` : ''}</div>`).join('');
  }

  function _renderHistorial(anexar = false) {
    const eventos = PSA.Trabajo.getActividad({ tarjetaId, limite: 100, ...(anexar && cursorActividad ? { antesId: cursorActividad } : {}) });
    const html = eventos.map(evento => `<li class="seguimiento-registro">
      <time datetime="${e(evento.created_at)}">${e(_fechaHora(evento.created_at))}</time>
      <p class="preserve-text">${e(PSA.Actividad.resumir(evento))}</p>
      ${_cambiosEvento(evento)}
      ${evento.actor ? `<p class="work-meta">${e(evento.actor)}</p>` : ''}</li>`).join('');
    if (anexar) $('seguimiento-historial').insertAdjacentHTML('beforeend', html);
    else $('seguimiento-historial').innerHTML = html || '<li class="empty">No hay actividad registrada.</li>';
    cursorActividad = eventos.length ? eventos[eventos.length - 1].id : cursorActividad;
    $('seguimiento-historial-mas').hidden = eventos.length < 100;
  }

  function render() {
    if (!dialogo().open) return;
    try {
      const tarjeta = _tarjeta();
      if (!tarjeta) { reiniciar(); return; }
      $('seguimiento-tarjeta').textContent = tarjeta.titulo;
      _renderRegistros();
      _renderHistorial();
      _actualizarControles();
    } catch (error) {
      $('seguimiento-error').textContent = 'No se pudo consultar el seguimiento: ' + error.message;
    }
  }

  function _cambiarTab(nombre, enfocar = false) {
    dialogo().querySelectorAll('[data-seguimiento-tab]').forEach(boton => {
      const activo = boton.dataset.seguimientoTab === nombre;
      boton.setAttribute('aria-selected', String(activo));
      boton.tabIndex = activo ? 0 : -1;
      $(boton.getAttribute('aria-controls')).hidden = !activo;
      if (activo && enfocar) boton.focus();
    });
  }

  function abrir(id, apartado = 'historial') {
    if (operando || PSA.DB.ocupado || dialogo().open) return;
    const tarjeta = PSA.Trabajo.getTarjetas().find(fila => fila.id === id);
    if (!tarjeta) throw new Error('La tarjeta ya no está disponible.');
    tarjetaId = id;
    origen = document.activeElement;
    editor = null;
    confirmacion = null;
    formulario().hidden = true;
    $('seguimiento-confirmacion').hidden = true;
    $('seguimiento-error').textContent = '';
    $('seguimiento-status').textContent = '';
    _cambiarTab(apartado === 'registros' ? 'registros' : 'historial');
    dialogo().showModal();
    render();
    dialogo().querySelector('[role="tab"][aria-selected="true"]').focus();
  }

  function _valoresFormulario() {
    return JSON.stringify(Array.from(new FormData(formulario()).entries()));
  }

  function _confirmar(texto, accion) {
    confirmacion = accion;
    $('seguimiento-confirmar-texto').textContent = texto;
    $('seguimiento-confirmacion').hidden = false;
    _actualizarControles();
    $('seguimiento-confirmar-texto').focus();
  }

  function _descartar(accion) {
    if (editor && _valoresFormulario() !== inicial) _confirmar('¿Descartar los cambios sin guardar?', accion);
    else accion();
  }

  function cerrar() {
    if (_bloqueado()) return;
    _descartar(() => reiniciar());
  }

  function reiniciar() {
    if (operando) return;
    editor = null;
    confirmacion = null;
    tarjetaId = '';
    formulario().hidden = true;
    if (dialogo().open) dialogo().close();
    if (origen?.isConnected && !origen.closest('[inert]')) origen.focus();
    else document.querySelector('#tablero-titulo')?.focus();
  }

  function _editar(registro = null) {
    if (_bloqueado() || _soloLectura() || editor) return;
    editor = registro ? { id: registro.id } : { clave_creacion: PSA.genId() };
    const fecha = new Date();
    const hoy = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
    campo('fecha').value = registro ? registro.fecha : hoy;
    campo('tipo').value = registro ? registro.tipo : '';
    campo('descripcion').value = registro ? registro.descripcion : '';
    campo('estado').value = registro ? registro.estado : 'Pendiente';
    campo('vencimiento').value = registro ? registro.vencimiento : '';
    inicial = _valoresFormulario();
    $('seguimiento-form-titulo').textContent = registro ? 'Editar registro' : 'Registrar novedad';
    $('seguimiento-error').textContent = '';
    formulario().hidden = false;
    _actualizarControles();
    campo('descripcion').focus();
  }

  async function _operacion(accion, mensaje) {
    if (_bloqueado() || _soloLectura()) return;
    operando = true;
    $('seguimiento-error').textContent = '';
    $('seguimiento-status').textContent = 'Guardando…';
    _actualizarControles();
    try {
      await accion();
      editor = null;
      confirmacion = null;
      formulario().hidden = true;
      $('seguimiento-confirmacion').hidden = true;
      PSA.renderTodo();
      $('seguimiento-status').textContent = mensaje;
      $('seguimiento-nuevo').focus();
    } catch (error) {
      $('seguimiento-status').textContent = '';
      $('seguimiento-error').textContent = 'No se guardó: ' + error.message;
    } finally {
      operando = false;
      _actualizarControles();
      if (!editor && !confirmacion) $('seguimiento-nuevo').focus();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('seguimiento-cerrar').addEventListener('click', cerrar);
    dialogo().addEventListener('cancel', event => { event.preventDefault(); cerrar(); });
    dialogo().addEventListener('keydown', event => {
      if (event.key === 'Escape') event.stopPropagation();
      const tab = event.target.closest('[data-seguimiento-tab]');
      if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const destino = event.key === 'Home' ? 'registros' : event.key === 'End' ? 'historial'
        : tab.dataset.seguimientoTab === 'registros' ? 'historial' : 'registros';
      _cambiarTab(destino, true);
    });
    dialogo().querySelectorAll('[data-seguimiento-tab]').forEach(boton =>
      boton.addEventListener('click', () => _cambiarTab(boton.dataset.seguimientoTab)));
    $('seguimiento-nuevo').addEventListener('click', () => _editar());
    $('seguimiento-cancelar-form').addEventListener('click', () => {
      if (_bloqueado()) return;
      _descartar(() => { editor = null; formulario().hidden = true; _actualizarControles(); $('seguimiento-nuevo').focus(); });
    });
    $('seguimiento-no-confirmar').addEventListener('click', () => {
      confirmacion = null;
      $('seguimiento-confirmacion').hidden = true;
      _actualizarControles();
      (editor ? campo('descripcion') : $('seguimiento-nuevo')).focus();
    });
    $('seguimiento-confirmar').addEventListener('click', () => {
      if (_bloqueado() || !confirmacion) return;
      const accion = confirmacion;
      confirmacion = null;
      $('seguimiento-confirmacion').hidden = true;
      accion();
    });
    formulario().addEventListener('submit', event => {
      event.preventDefault();
      if (!editor || _bloqueado() || _soloLectura() || !formulario().reportValidity()) return;
      const datos = Object.fromEntries(new FormData(formulario()));
      const entrada = { ...datos, ...editor, tarjeta_id: tarjetaId };
      _operacion(() => PSA.Trabajo.guardarSeguimiento(entrada), 'Registro guardado.');
    });
    $('seguimiento-lista').addEventListener('click', event => {
      const boton = event.target.closest('[data-seguimiento-editar], [data-seguimiento-eliminar]');
      if (!boton || boton.disabled || _bloqueado() || _soloLectura()) return;
      const id = boton.dataset.seguimientoEditar || boton.dataset.seguimientoEliminar;
      const registro = registros.get(id);
      if (!registro) { $('seguimiento-error').textContent = 'El registro ya no está disponible. Vuelva a abrir el seguimiento.'; return; }
      if (boton.dataset.seguimientoEditar) _editar(registro);
      else _confirmar('¿Eliminar este registro de seguimiento? Se conservará su auditoría.',
        () => _operacion(() => PSA.Trabajo.eliminarSeguimiento(id, tarjetaId), 'Registro eliminado.'));
    });
    $('seguimiento-mas').addEventListener('click', () => {
      try { _renderRegistros(true); _actualizarControles(); }
      catch (error) { $('seguimiento-error').textContent = error.message; }
    });
    $('seguimiento-historial-mas').addEventListener('click', () => {
      try { _renderHistorial(true); }
      catch (error) { $('seguimiento-error').textContent = error.message; }
    });
    window.addEventListener('psa:db-state', _actualizarControles);
  });

  PSA.Seguimiento = { abrir, render, reiniciar, get abierto() { return dialogo().open; } };
})();