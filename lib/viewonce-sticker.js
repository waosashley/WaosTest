const U = require('./utils');
const VerUnaVez = require('./verunavez');

// Interruptor por chat: ¿aceptan !s y !sa mensajes de una sola vista citados?
// Persistido en data/viewonce-sticker.json. Por defecto activado; apagado ⇒ el bot los ignora.
const estados = U.loadJSON('viewonce-sticker.json', {});

function activo(chatJid) {
  return estados[chatJid] !== false;
}

function setActivo(chatJid, valor) {
  estados[chatJid] = !!valor;
  U.saveJSON('viewonce-sticker.json', estados);
}

// Resuelve el CITADO de una sola vista (primero la caché del !view, si no descarga directa) en la
// misma forma que devuelve U.getQuotedMedia: { type: 'image'|'video'|'audio', media: null, buffer, mimetype }.
// Null si lo citado no es view-once o el interruptor del chat está apagado.
// ¿El CITADO de este mensaje es de una sola vista? (sincrónico, sin descargar nada)
const esCitadaViewOnce = msg => !!VerUnaVez.unaVez(VerUnaVez.contexto(msg)?.quotedMessage);

async function citado(msg, chat, { incluirAudio = true } = {}) {
  if (!activo(chat)) return null;
  const vo = await VerUnaVez.deCitado(VerUnaVez.contexto(msg));
  if (!vo || (!incluirAudio && vo.tipo === 'audio')) return null;
  return { type: vo.tipo, media: null, buffer: vo.buffer, mimetype: vo.mimetype };
}

module.exports = { activo, setActivo, citado, esCitadaViewOnce };
