'use strict';

(function () {
  const hojas = new WeakMap();

  function posicionar(ficha, origen) {
    if (ficha.hidden || !origen || !origen.isConnected) return;
    const rect = origen.getBoundingClientRect();
    try {
      let hoja = hojas.get(ficha);
      if (!hoja) {
        hoja = new CSSStyleSheet();
        hoja.replaceSync('#' + ficha.id + ' {}');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, hoja];
        hojas.set(ficha, hoja);
      }
      const estilo = hoja.cssRules[0].style;
      const abajo = window.innerHeight - rect.bottom - 20;
      const arriba = rect.top - 20;
      const usarAbajo = abajo >= Math.min(220, arriba);
      const altura = Math.min(420, Math.max(60, usarAbajo ? abajo : arriba), window.innerHeight - 24);
      estilo.setProperty('max-height', Math.max(24, altura) + 'px');
      const dimensiones = ficha.getBoundingClientRect();
      const izquierda = Math.max(12, Math.min(rect.left, window.innerWidth - dimensiones.width - 12));
      const superior = Math.max(12, Math.min(usarAbajo ? rect.bottom + 8 : rect.top - dimensiones.height - 8,
        window.innerHeight - dimensiones.height - 12));
      estilo.setProperty('left', Math.round(izquierda) + 'px');
      estilo.setProperty('top', Math.round(superior) + 'px');
    } catch (error) {
      console.warn('[PSA.FichaInformativa] Posición de ficha predeterminada:', error);
    }
  }

  window.PSA = window.PSA || {};
  window.PSA.FichaInformativa = { posicionar };
})();
