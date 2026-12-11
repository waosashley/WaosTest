// Último sticker recibido directo (no citado) por grupo. Solo en memoria, para diagnóstico.
const ultimos = new Map();

function guardar(groupJid, mensaje) {
  ultimos.set(groupJid, { mensaje, ts: Date.now() });
}

function obtener(groupJid) {
  return ultimos.get(groupJid) || null;
}

module.exports = { guardar, obtener };
