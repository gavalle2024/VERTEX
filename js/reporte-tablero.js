'use strict';

(function () {
  const PSA = window.PSA;
  const $ = id => document.getElementById(id);
  const e = valor => PSA.escapeHtml(valor == null ? '' : String(valor));
  const TAMANO_PAGINA = 200;
  const FORMATO_PARTES_BA = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  let tituloAnterior = '';

  function _fechaUTC(clave) {
    if (typeof clave !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(clave)) {
      throw new Error('Ingrese fechas válidas.');
    }
    const [anio, mes, dia] = clave.split('-').map(Number);
    const fecha = new Date(Date.UTC(anio, mes - 1, dia, 12));
    if (fecha.toISOString().slice(0, 10) !== clave) throw new Error('Ingrese fechas válidas.');
    return fecha;
  }

  function _clave(fecha) {
    return fecha.toISOString().slice(0, 10);
  }

  function _semanaActual() {
    const hoy = _fechaUTC(PSA.fechaActualBuenosAires());
    const diferencia = (hoy.getUTCDay() + 6) % 7;
    const lunes = new Date(hoy);
    lunes.setUTCDate(lunes.getUTCDate() - diferencia);
    const domingo = new Date(lunes);
    domingo.setUTCDate(domingo.getUTCDate() + 6);
    return { desde: _clave(lunes), hasta: _clave(domingo) };
  }

  function _leerPeriodo() {
    const desde = $('reporte-desde').value;
    const hasta = $('reporte-hasta').value;
    _fechaUTC(desde);
    _fechaUTC(hasta);
    if (desde > hasta) throw new Error('La fecha inicial no puede ser posterior a la fecha final.');
    return { desde, hasta };
  }

  function _formularioValido() {
    if (!PSA.DB.tieneArchivo) return false;
    const tableroId = $('reporte-tablero').value;
    if (!tableroId || !PSA.Trabajo.getTableros().some(tablero => tablero.id === tableroId)) return false;
    try {
      _leerPeriodo();
      return true;
    } catch (error) {
      if (error instanceof Error &&
        (error.message === 'Ingrese fechas válidas.' ||
          error.message === 'La fecha inicial no puede ser posterior a la fecha final.')) return false;
      throw error;
    }
  }

  function _actualizarEstadoFormulario() {
    const valido = _formularioValido();
    $('reporte-pdf').disabled = !valido;
    if (valido) $('reporte-error').textContent = '';
  }

  function _invalidarDocumento() {
    $('reporte-documento').hidden = true;
    $('reporte-documento-impresion').hidden = true;
  }

  function _actividadCompleta(tableroId) {
    const eventos = [];
    let antesId;
    while (true) {
      const opciones = { tableroId, limite: TAMANO_PAGINA };
      if (antesId !== undefined) opciones.antesId = antesId;
      const pagina = PSA.Trabajo.getActividad(opciones);
      eventos.push(...pagina);
      if (pagina.length < TAMANO_PAGINA) break;
      const ultimoId = pagina[pagina.length - 1].id;
      if (ultimoId === antesId) throw new Error('No se pudo continuar la lectura paginada de actividad.');
      antesId = ultimoId;
    }
    return eventos;
  }

  function _instante(valor) {
    if (typeof valor !== 'string') return NaN;
    const local = valor.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?$/);
    let valores;
    let milisegundo = 0;
    if (local) {
      valores = local.slice(1, 7);
      milisegundo = Number((local[7] || '0').padEnd(3, '0'));
    } else {
      const fecha = new Date(valor);
      if (Number.isNaN(fecha.getTime())) return NaN;
      valores = Object.fromEntries(FORMATO_PARTES_BA.formatToParts(fecha)
        .map(parte => [parte.type, parte.value]));
      milisegundo = fecha.getUTCMilliseconds();
      return Date.UTC(Number(valores.year), Number(valores.month) - 1, Number(valores.day),
        Number(valores.hour), Number(valores.minute), Number(valores.second), milisegundo);
    }
    return Date.UTC(Number(valores[0]), Number(valores[1]) - 1, Number(valores[2]),
      Number(valores[3]), Number(valores[4]), Number(valores[5] || 0), milisegundo);
  }

  function _seguimiento(evento) {
    if (!evento.tipo.startsWith('seguimiento_')) return '';
    let datos;
    try { datos = JSON.parse(evento.detalle); } catch { return ''; }
    const fila = datos.actual || datos.anterior;
    if (!fila) return '';
    const campos = [
      fila.fecha && `Fecha: ${PSA.formatFecha(fila.fecha)}`,
      fila.tipo && `Tipo: ${fila.tipo}`,
      fila.estado && `Estado: ${fila.estado}`,
      fila.vencimiento && `Vencimiento: ${PSA.formatFecha(fila.vencimiento)}`,
      fila.descripcion && `Descripción: ${fila.descripcion}`
    ].filter(Boolean);
    return campos.join(' · ');
  }

  function _textoActividad(evento) {
    const resumen = PSA.Actividad.resumir(evento) || evento.tipo;
    const detalleSeguimiento = _seguimiento(evento);
    return detalleSeguimiento ? `${resumen} ${detalleSeguimiento}` : resumen;
  }

  function _tarjetaHTML(tarjeta, lista, eventos, incluirActividades) {
    const estado = [
      tarjeta.completada ? 'Completada' : 'Pendiente',
      tarjeta.archivada ? 'Archivada' : 'Activa'
    ].join(' · ');
    const responsables = tarjeta.responsables.map(item => item.nombre).join(', ') || 'Sin responsables';
    const etiquetas = tarjeta.etiquetas.map(item => item.nombre).join(', ') || 'Sin etiquetas';
    const prioridad = tarjeta.prioridad === 'Urgente' ? 'Crítica' : (tarjeta.prioridad || 'Sin prioridad');
    const descripcion = tarjeta.descripcion
      ? `<p class="report-copy"><strong>Descripción:</strong> ${e(tarjeta.descripcion)}</p>` : '';
    const observaciones = tarjeta.observaciones
      ? `<p class="report-copy"><strong>Observaciones:</strong> ${e(tarjeta.observaciones)}</p>` : '';
    const fechas = [
      tarjeta.created_at && `Creación: ${e(PSA.formatFechaHora(tarjeta.created_at))}`,
      tarjeta.inicio && `Inicio: ${e(PSA.formatFecha(tarjeta.inicio))}`,
      tarjeta.vencimiento && `Vencimiento: ${e(PSA.formatFecha(tarjeta.vencimiento))}`
    ].filter(Boolean).join(' · ');
    const historial = incluirActividades && eventos.length
      ? `<h5>Actividad del período</h5><ol class="report-events">${eventos.map(evento => `<li>
          <div class="report-event-heading"><strong>${e(_textoActividad(evento))}</strong>
            <time datetime="${e(evento.created_at)}">${e(PSA.formatFechaHora(evento.created_at))}</time></div>
          <p>Origen registrado: ${e(evento.actor || 'No registrado')}</p>
        </li>`).join('')}</ol>`
      : '';
    return `<article class="report-card">
      <h4>${e(tarjeta.titulo || 'Tarjeta sin título')}</h4>
      <p class="report-card-meta">${e(lista ? lista.nombre : 'Etapa no disponible')} · ${e(prioridad)} · ${e(estado)}</p>
      <p><strong>Responsables:</strong> ${e(responsables)}</p>
      <p><strong>Etiquetas:</strong> ${e(etiquetas)}</p>
      ${fechas ? `<p>${fechas}</p>` : ''}
      ${descripcion}${observaciones}
      ${historial}
    </article>`;
  }

  function _armarDocumento(tableroId, periodo, incluirSinActividad, incluirActividades) {
    const tablero = PSA.Trabajo.getTableros().find(item => item.id === tableroId);
    if (!tablero) throw new Error('El tablero seleccionado ya no está disponible.');
    const proyecto = PSA.DB.getProyectos().find(item => item.id === tablero.proyecto_id);
    const listas = PSA.Trabajo.getListas(tableroId);
    const tarjetas = PSA.Trabajo.getTarjetas().filter(item =>
      item.tablero_id === tableroId && !item.archivada);
    const tarjetasPorId = new Map(tarjetas.map(tarjeta => [tarjeta.id, tarjeta]));
    const eventosLeidos = incluirActividades || incluirSinActividad
      ? _actividadCompleta(tableroId).filter(evento => {
        const fecha = PSA.fechaEnBuenosAires(evento.created_at);
        return fecha >= periodo.desde && fecha <= periodo.hasta;
      }).sort((a, b) => _instante(a.created_at) - _instante(b.created_at) || a.id - b.id)
      : [];
    const eventosTarjetaPeriodo = eventosLeidos.filter(evento =>
      evento.tarjeta_id && tarjetasPorId.has(evento.tarjeta_id));
    const eventosPeriodo = incluirActividades
      ? eventosLeidos.filter(evento => !evento.tarjeta_id || tarjetasPorId.has(evento.tarjeta_id))
      : [];
    const eventosTarjeta = new Map();
    for (const evento of eventosTarjetaPeriodo) {
      if (!eventosTarjeta.has(evento.tarjeta_id)) eventosTarjeta.set(evento.tarjeta_id, []);
      eventosTarjeta.get(evento.tarjeta_id).push(evento);
    }

    const tarjetasCreadas = new Set(eventosPeriodo
      .filter(evento => evento.tipo === 'tarjeta_creada' && evento.tarjeta_id)
      .map(evento => evento.tarjeta_id));
    const tarjetasModificadas = new Set(eventosPeriodo
      .filter(evento => evento.tarjeta_id && evento.tipo !== 'tarjeta_creada')
      .map(evento => evento.tarjeta_id));
    const tarjetasSeguimiento = new Set(eventosPeriodo
      .filter(evento => evento.tarjeta_id && evento.tipo.startsWith('seguimiento_'))
      .map(evento => evento.tarjeta_id));
    const tarjetasCompletadas = new Set(eventosPeriodo
      .filter(evento => evento.tarjeta_id && evento.tipo === 'tarea_completada')
      .map(evento => evento.tarjeta_id));
    const tarjetasConActividad = new Set(eventosTarjeta.keys());
    const tituloProyecto = proyecto ? proyecto.nombre : 'Proyecto no disponible';
    const generado = PSA.formatFechaHora(new Date());
    const sinActividadHTML = incluirSinActividad
      ? `<section class="report-section">
          <h2>Tarjetas sin actividad registrada en el período</h2>
          ${tarjetas.filter(tarjeta => !tarjetasConActividad.has(tarjeta.id)).length
            ? tarjetas.filter(tarjeta => !tarjetasConActividad.has(tarjeta.id))
              .sort((a, b) => String(a.titulo).localeCompare(String(b.titulo), 'es'))
              .map(tarjeta => `<p class="report-no-activity">${e(tarjeta.titulo)} · ${
                e(listas.find(lista => lista.id === tarjeta.lista_id)?.nombre || 'Etapa no disponible')
              }</p>`).join('')
            : '<p>No hay tarjetas sin actividad registrada durante este período.</p>'}
        </section>` : '';
    const etapasHTML = listas.map(lista => {
      const activas = tarjetas.filter(tarjeta => tarjeta.lista_id === lista.id).length;
      return `<tr><th scope="row">${e(lista.nombre)}</th><td>${activas}</td></tr>`;
    }).join('') || '<tr><td colspan="2">No hay etapas en este tablero.</td></tr>';
    const detalleHTML = listas.map(lista => {
      const deEtapa = tarjetas.filter(tarjeta => tarjeta.lista_id === lista.id);
      if (!deEtapa.length) return '';
      return `<section class="report-section">
        <h3>${e(lista.nombre)}</h3>
        ${deEtapa.map(tarjeta => _tarjetaHTML(
          tarjeta, lista, eventosTarjeta.get(tarjeta.id) || [], incluirActividades
        )).join('')}
      </section>`;
    }).join('');
    const eventosNoTarjeta = incluirActividades ? eventosPeriodo.filter(evento =>
      !evento.tarjeta_id || !tarjetasPorId.has(evento.tarjeta_id)) : [];
    const eventosGeneral = incluirActividades && eventosNoTarjeta.length
      ? `<section class="report-section">
          <h2>Otras actividades del tablero</h2>
          <ol class="report-events">${eventosNoTarjeta.map(evento => `<li>
            <div class="report-event-heading"><strong>${e(_textoActividad(evento))}</strong>
              <time datetime="${e(evento.created_at)}">${e(PSA.formatFechaHora(evento.created_at))}</time></div>
            <p>${e(evento.tarjeta_titulo || evento.actor || evento.tipo)}</p>
          </li>`).join('')}</ol>
        </section>` : '';
    const avisoHistorial = incluirActividades
      ? '<p class="report-disclaimer">Este informe refleja únicamente los eventos conservados en el historial de VERTEX. No infiere acciones anteriores a su registro ni cambios que no hayan generado un evento.</p>'
      : '';

    return `<header class="report-header">
      <p class="report-brand">VERTEX · Gestión de proyectos</p>
      <h1>Reporte semanal de tablero</h1>
      <p class="report-subtitle">${e(tituloProyecto)} · ${e(tablero.nombre)}</p>
      <p class="report-state"><strong>Estado operativo actual al momento de generar el reporte:</strong>
        ${e(PSA.Trabajo.ESTADOS_OPERATIVOS[tablero.estado_operativo])}</p>
      ${tablero.estado_operativo !== 'en_curso'
        ? `<p class="report-copy report-state"><strong>Motivo actual:</strong> ${e(tablero.motivo_estado)}</p>` : ''}
      <p><strong>Período:</strong> ${e(PSA.formatFecha(periodo.desde))} al ${e(PSA.formatFecha(periodo.hasta))}</p>
      <p><strong>Zona horaria:</strong> America/Argentina/Buenos_Aires · <strong>Generado:</strong> ${e(generado)}</p>
    </header>
    <section class="report-section">
      <h2>Resumen ejecutivo</h2>
      <dl class="report-metrics">
        <div><dt>Tarjetas activas</dt><dd>${tarjetas.length}</dd></div>
        ${incluirActividades ? `
          <div><dt>Eventos registrados</dt><dd>${eventosPeriodo.length}</dd></div>
          <div><dt>Tarjetas creadas</dt><dd>${tarjetasCreadas.size}</dd></div>
          <div><dt>Tarjetas con cambios</dt><dd>${tarjetasModificadas.size}</dd></div>
          <div><dt>Tarjetas con seguimiento</dt><dd>${tarjetasSeguimiento.size}</dd></div>
          <div><dt>Marcadas completadas</dt><dd>${tarjetasCompletadas.size}</dd></div>` : ''}
      </dl>
    </section>
    <section class="report-section">
      <h2>Distribución actual por etapa</h2>
      <table class="report-table"><thead><tr><th scope="col">Etapa</th>
        <th scope="col">Tarjetas activas</th>
      </tr></thead><tbody>${etapasHTML}</tbody></table>
    </section>
    <section class="report-section">
      <h2>Tarjetas activas del tablero</h2>
      ${detalleHTML || '<p>No hay tarjetas activas en este tablero.</p>'}
    </section>
    ${eventosGeneral}${sinActividadHTML}${avisoHistorial}
    <footer class="report-footer">VERTEX · Reporte generado en hora de Buenos Aires</footer>`;
  }

  function _mostrarError(error) {
    $('reporte-error').textContent = error.message || String(error);
  }

  function _actualizarTableros(seleccionado) {
    const select = $('reporte-tablero');
    const tableros = PSA.Trabajo.getTableros();
    const proyectos = PSA.DB.getProyectos();
    select.replaceChildren(new Option('Seleccione un tablero', ''));
    for (const tablero of tableros) {
      const proyecto = proyectos.find(item => item.id === tablero.proyecto_id);
      const opcion = new Option(
        `${proyecto ? proyecto.nombre + ' · ' : ''}${tablero.nombre}${tablero.archivado ? ' · Archivado' : ''}`,
        tablero.id
      );
      select.add(opcion);
    }
    select.value = tableros.some(tablero => tablero.id === seleccionado) ? seleccionado : '';
  }

  function abrir(tableroId) {
    try {
      if (!PSA.DB.tieneArchivo) throw new Error('Conecte la base de datos para generar el reporte.');
      _actualizarTableros(tableroId);
      const semana = _semanaActual();
      $('reporte-desde').value = semana.desde;
      $('reporte-hasta').value = semana.hasta;
      $('reporte-sin-actividad').checked = false;
      $('reporte-incluir-actividades').checked = true;
      $('reporte-error').textContent = '';
      _invalidarDocumento();
      if (!$('reporte-dialog').open) $('reporte-dialog').showModal();
      _actualizarEstadoFormulario();
      $('reporte-tablero').focus();
    } catch (error) {
      _mostrarError(error);
      if (!$('reporte-dialog').open) $('reporte-dialog').showModal();
    }
  }

  function _generarDocumento(mostrarVistaPrevia) {
    try {
      if (!PSA.DB.tieneArchivo) throw new Error('Conecte la base de datos para generar el reporte.');
      const tableroId = $('reporte-tablero').value;
      if (!tableroId) throw new Error('Seleccione un tablero.');
      const periodo = _leerPeriodo();
      const documento = _armarDocumento(tableroId, periodo, $('reporte-sin-actividad').checked,
        $('reporte-incluir-actividades').checked);
      $('reporte-documento').innerHTML = documento;
      $('reporte-documento-impresion').innerHTML = documento;
      $('reporte-documento').hidden = !mostrarVistaPrevia;
      $('reporte-documento-impresion').hidden = true;
      _actualizarEstadoFormulario();
      $('reporte-error').textContent = '';
      if (mostrarVistaPrevia) $('reporte-documento').scrollIntoView({ block: 'start' });
      return true;
    } catch (error) {
      _mostrarError(error);
      _actualizarEstadoFormulario();
      return false;
    }
  }

  function generarVistaPrevia() {
    return _generarDocumento(true);
  }

  function imprimir() {
    if (!_formularioValido()) {
      _actualizarEstadoFormulario();
      _mostrarError(new Error('Seleccione un tablero y un período válido.'));
      return false;
    }
    if (!_generarDocumento(false)) return false;
    const tablero = PSA.Trabajo.getTableros().find(item => item.id === $('reporte-tablero').value);
    const periodo = _leerPeriodo();
    const slug = (tablero ? tablero.nombre : 'tablero').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
    tituloAnterior = document.title;
    document.title = `Reporte-semanal-${slug}-${periodo.desde}-${periodo.hasta}`;
    $('reporte-documento-impresion').hidden = false;
    document.body.classList.add('printing-report');
    window.print();
    return true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('reporte-semana-actual').addEventListener('click', () => {
      const semana = _semanaActual();
      $('reporte-desde').value = semana.desde;
      $('reporte-hasta').value = semana.hasta;
      _invalidarDocumento();
      _actualizarEstadoFormulario();
    });
    $('reporte-vista-previa').addEventListener('click', generarVistaPrevia);
    $('reporte-pdf').addEventListener('click', imprimir);
    $('reporte-cerrar').addEventListener('click', () => $('reporte-dialog').close());
    $('reporte-dialog').addEventListener('cancel', () => { $('reporte-error').textContent = ''; });
    $('reporte-dialog').addEventListener('close', () => {
      document.body.classList.remove('printing-report');
      $('reporte-documento-impresion').hidden = true;
      if (tituloAnterior) document.title = tituloAnterior;
      tituloAnterior = '';
    });
    $('reporte-dialog').addEventListener('input', event => {
      if (event.target.matches('#reporte-tablero, #reporte-desde, #reporte-hasta, #reporte-sin-actividad, #reporte-incluir-actividades')) {
        _invalidarDocumento();
        _actualizarEstadoFormulario();
      }
    });
    $('reporte-dialog').addEventListener('change', event => {
      if (event.target.matches('#reporte-tablero, #reporte-desde, #reporte-hasta, #reporte-sin-actividad, #reporte-incluir-actividades')) {
        _invalidarDocumento();
        _actualizarEstadoFormulario();
      }
    });
    window.addEventListener('afterprint', () => {
      document.body.classList.remove('printing-report');
      $('reporte-documento-impresion').hidden = true;
      if (tituloAnterior) document.title = tituloAnterior;
      tituloAnterior = '';
    });
  });

  PSA.ReporteTablero = { abrir, generarVistaPrevia, imprimir };
})();
