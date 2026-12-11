// Mensajes recientes por grupo y usuario: { key, t }. Solo en memoria; se pierde al reiniciar el bot.
const MAX_MENSAJES_POR_USUARIO = 500;
const RETENCION_MS = 7 * 24 * 60 * 60 * 1000;

const porUsuario = new Map();

const clave = (groupJid, jid) => `${groupJid}:${jid}`;

function registrar(groupJid, jid, key, ahora = Date.now()) {
  const k = clave(groupJid, jid);
  const lista = porUsuario.get(k) || [];
  lista.push({ key, t: ahora });
  while (lista.length > 0 && (lista.length > MAX_MENSAJES_POR_USUARIO || ahora - lista[0].t > RETENCION_MS)) lista.shift();
  porUsuario.set(k, lista);
}

// Claves de los mensajes de jid en groupJid enviados dentro de los últimos ms (sin ms = todos los guardados).
function obtener(groupJid, jid, ms = null, ahora = Date.now()) {
  const lista = porUsuario.get(clave(groupJid, jid)) || [];
  return lista
    .filter(e => ms == null || ahora - e.t <= ms)
    .map(e => e.key);
}

function olvidar(groupJid, jid, keys) {
  const k = clave(groupJid, jid);
  const ids = new Set(keys.map(key => key.id));
  const lista = porUsuario.get(k);
  if (!lista) return;
  porUsuario.set(k, lista.filter(e => !ids.has(e.key.id)));
}

module.exports = { registrar, obtener, olvidar };
