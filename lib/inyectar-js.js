// El visor de WhatsApp parece ejecutar solo el primer bloque <script>: el código extra va dentro del último.
function inyectarJS(html, js) {
  const i = html.lastIndexOf('</script>');
  if (i < 0) return html.replace('</body>', '<script>' + js + '</script></body>');
  return html.slice(0, i) + '\n' + js + '\n' + html.slice(i);
}

module.exports = { inyectarJS };
