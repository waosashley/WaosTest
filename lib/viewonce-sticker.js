const U = require('./utils');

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

module.exports = { activo, setActivo };
