// Stickers recientes por grupo con sus hashes de baneo: { id, key, fileSha, audioSha }. Solo en memoria; se pierde al reiniciar el bot.
const MAX_POR_GRUPO = 2000;
const RETENCION_MS = 7 * 24 * 60 * 60 * 1000;

const porGrupo = new Map();

function registrar(groupJid, key, fileSha, audioSha = null, ahora = Date.now()) {
  const lista = porGrupo.get(groupJid) || [];
  lista.push({ id: key.id, key, fileSha, audioSha, t: ahora });
  while (lista.length > 0 && (lista.length > MAX_POR_GRUPO || ahora - lista[0].t > RETENCION_MS)) lista.shift();
  porGrupo.set(groupJid, lista);
}

function obtener(groupJid) {
  return porGrupo.get(groupJid) || [];
}

function olvidar(groupJid, ids) {
  const lista = porGrupo.get(groupJid);
  if (!lista) return;
  const quitar = new Set(ids);
  porGrupo.set(groupJid, lista.filter(e => !quitar.has(e.id)));
}

module.exports = { registrar, obtener, olvidar };
