// Aplica el tema guardado antes de pintar la página (evita un destello del tema oscuro).
// Va en un archivo aparte para que la política de seguridad (CSP) pueda prohibir scripts en línea.
try {
  var th = localStorage.getItem('wfg-theme');
  if (th === 'light' || th === 'cb') document.documentElement.dataset.theme = th;
} catch (e) {}
