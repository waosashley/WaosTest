// Genera una página de prueba de un tamaño dado (en KB) con un texto visible.
module.exports = function (kb) {
  const relleno = 'A'.repeat(kb * 1024);
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:14px;background:#111;color:#eee;font-family:Arial,sans-serif">
<h2 style="color:#ff3b4e;margin:0 0 10px">Tamaño ${kb} KB</h2>
<p>Si ves este texto, la tarjeta de ${kb} KB sí se renderiza.</p>
<div style="display:none">${relleno}</div>
</body></html>`;
};
