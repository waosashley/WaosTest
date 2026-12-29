// Lo que lee quien recibe un mensaje, con botón o sin él: título, texto, enlaces de los botones y pie
module.exports = m => {
  const i = m.interactiveMessage;
  if (!i) return m.extendedTextMessage?.text ?? m.text;
  return [i.header?.title, i.body?.text, ...i.nativeFlowMessage.buttons.map(b => JSON.parse(b.buttonParamsJson).url), i.footer?.text].filter(Boolean).join('\n');
};
