// Texto de los argumentos o, si no hay, del mensaje citado
function textoDe(args, msg) {
  const texto = args.join(' ').trim();
  if (texto) return texto;
  const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return (q?.conversation || q?.extendedTextMessage?.text || '').trim();
}

module.exports = { textoDe };
