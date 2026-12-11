const U = require('./utils');

// Baneos globales: U.bannedStickers (bannedStickers.json, los de la dueña).
// Baneos por grupo: porGrupo (groupBannedStickers.json), creados por admins.
// levantados: stickers baneados globalmente que un admin desbaneó solo en ese grupo.
const porGrupo = U.loadJSON('groupBannedStickers.json', {}); // { [groupJid]: { [hash]: true | { nowarn: true } } }
const levantados = U.loadJSON('groupUnbannedStickers.json', {}); // { [groupJid]: [hash] }

const guardarGrupos = () => U.saveJSON('groupBannedStickers.json', porGrupo);
const guardarLevantados = () => U.saveJSON('groupUnbannedStickers.json', levantados);

// Entrada de baneo que aplica a un sticker en un grupo (o null si no está baneado allí)
function entradaEn(groupJid, hash) {
  if (!hash) return null;
  if (groupJid && porGrupo[groupJid]?.[hash]) return porGrupo[groupJid][hash];
  if (groupJid && levantados[groupJid]?.includes(hash)) return null;
  return U.bannedStickers[hash] || null;
}

function estaBaneadoEnAlgunLado(hash) {
  return !!U.bannedStickers[hash] || Object.values(porGrupo).some(g => !!g[hash]);
}

function todosLosBaneados() {
  return new Set([...Object.keys(U.bannedStickers), ...Object.values(porGrupo).flatMap(g => Object.keys(g))]);
}

// Hashes que aplican en un grupo: globales no levantados allí + los baneados por ese grupo
function listarEn(groupJid) {
  const globales = Object.keys(U.bannedStickers).filter(h => entradaEn(groupJid, h));
  return [...new Set([...globales, ...Object.keys(porGrupo[groupJid] || {})])];
}

function listarGlobales() {
  return Object.keys(U.bannedStickers);
}

function banearGlobal(hashes, entrada) {
  for (const h of hashes) {
    U.bannedStickers[h] = entrada;
    for (const g of Object.keys(levantados)) levantados[g] = levantados[g].filter(x => x !== h);
  }
  U.saveJSON('bannedStickers.json', U.bannedStickers);
  guardarLevantados();
}

function desbanearGlobal(hashes) {
  for (const h of hashes) {
    delete U.bannedStickers[h];
    for (const g of Object.keys(levantados)) levantados[g] = levantados[g].filter(x => x !== h);
  }
  U.saveJSON('bannedStickers.json', U.bannedStickers);
  guardarLevantados();
}

function banearGrupo(groupJid, hashes, entrada) {
  porGrupo[groupJid] = porGrupo[groupJid] || {};
  for (const h of hashes) porGrupo[groupJid][h] = entrada;
  if (levantados[groupJid]) levantados[groupJid] = levantados[groupJid].filter(x => !hashes.includes(x));
  guardarGrupos();
  guardarLevantados();
}

// Quita el baneo de este grupo. Si el sticker es global, queda levantado solo aquí.
function desbanearGrupo(groupJid, hashes) {
  const quitadoDelGrupo = hashes.some(h => porGrupo[groupJid]?.[h]);
  for (const h of hashes) delete porGrupo[groupJid]?.[h];
  const globales = hashes.filter(h => U.bannedStickers[h]);
  if (globales.length) levantados[groupJid] = [...new Set([...(levantados[groupJid] || []), ...globales])];
  guardarGrupos();
  guardarLevantados();
  return { quitadoDelGrupo, levantadoGlobal: globales.length > 0 };
}

module.exports = {
  entradaEn, estaBaneadoEnAlgunLado, todosLosBaneados, listarEn, listarGlobales,
  banearGlobal, desbanearGlobal, banearGrupo, desbanearGrupo,
};
