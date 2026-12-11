// Nombre visible (pushName) de cada usuario, por JID (número o LID). Solo en memoria.
const MAX_NOMBRES = 5000;
const nombres = new Map();

function registrar(jids, nombre) {
  if (!nombre) return;
  for (const jid of jids) {
    if (!jid) continue;
    nombres.delete(jid);
    nombres.set(jid, nombre);
  }
  while (nombres.size > MAX_NOMBRES) nombres.delete(nombres.keys().next().value);
}

function obtener(jid) {
  return nombres.get(jid) || null;
}

module.exports = { registrar, obtener };
