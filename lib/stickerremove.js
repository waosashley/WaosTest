const U = require('./utils');

// Stickers que, enviados por un admin o owner, borran el mensaje citado y a sí mismos (!sremove add).
// { [groupJid]: { [fileSha | contentHash]: { fileSha, contentHash } } }: cada entrada se indexa por ambos hashes, como !addcmd
const porGrupo = U.loadJSON('stickerRemove.json', {});
const guardar = () => U.saveJSON('stickerRemove.json', porGrupo);
// Interruptor por grupo (!sremove on/off): { [groupJid]: false } = apagado; por defecto activo
const apagados = U.loadJSON('stickerRemoveOff.json', {});
const guardarApagados = () => U.saveJSON('stickerRemoveOff.json', apagados);

function activo(groupJid) {
  return !apagados[groupJid];
}

function setActivo(groupJid, valor) {
  if (valor) delete apagados[groupJid];
  else apagados[groupJid] = true;
  guardarApagados();
}

function registrar(groupJid, entry) {
  porGrupo[groupJid] = porGrupo[groupJid] || {};
  for (const h of [entry.fileSha, entry.contentHash]) if (h) porGrupo[groupJid][h] = entry;
  guardar();
}

function quitar(groupJid, entry) {
  const g = porGrupo[groupJid];
  if (!g) return;
  for (const h of [entry.fileSha, entry.contentHash]) if (h) delete g[h];
  if (!Object.keys(g).length) delete porGrupo[groupJid];
  guardar();
}

function entradaEn(groupJid, hashes) {
  const g = porGrupo[groupJid];
  if (!g) return null;
  return hashes.filter(Boolean).map(h => g[h]).find(Boolean) || null;
}

// Una entrada por sticker (se deduplica por fileSha, que siempre existe)
function listar(groupJid) {
  const vistos = new Map();
  for (const e of Object.values(porGrupo[groupJid] || {})) vistos.set(e.fileSha, e);
  return [...vistos.values()];
}

module.exports = { registrar, quitar, entradaEn, listar, activo, setActivo };
