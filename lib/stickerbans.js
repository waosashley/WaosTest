const U = require('./utils');

// Baneos globales: U.bannedStickers (bannedStickers.json, los de la dueña).
// Baneos por grupo: porGrupo (groupBannedStickers.json), creados por admins.
// levantados: stickers baneados globalmente que un admin desbaneó solo en ese grupo.
const porGrupo = U.loadJSON('groupBannedStickers.json', {}); // { [groupJid]: { [hash]: true | { nowarn: true } } }
const levantados = U.loadJSON('groupUnbannedStickers.json', {}); // { [groupJid]: [hash] }
// Baneos de comunidad (!bansticker comunidad): { [comunidadJid]: { [hash]: entrada } }
const porComunidad = U.loadJSON('comunidadBannedStickers.json', {});
const guardarComunidades = () => U.saveJSON('comunidadBannedStickers.json', porComunidad);

const guardarGrupos = () => U.saveJSON('groupBannedStickers.json', porGrupo);
const guardarLevantados = () => U.saveJSON('groupUnbannedStickers.json', levantados);

// Entrada de baneo que aplica a un sticker en un grupo (o null si no está baneado allí)
function entradaEn(groupJid, hash) {
  if (!hash) return null;
  if (groupJid && porGrupo[groupJid]?.[hash]) return porGrupo[groupJid][hash];
  if (groupJid && levantados[groupJid]?.includes(hash)) return null;
  const comunidad = groupJid && U.comunidadCacheada(groupJid);
  if (comunidad && porComunidad[comunidad]?.[hash]) return porComunidad[comunidad][hash];
  return U.bannedStickers[hash] || null;
}

function estaBaneadoEnAlgunLado(hash) {
  return !!U.bannedStickers[hash] || Object.values(porGrupo).some(g => !!g[hash]) || Object.values(porComunidad).some(c => !!c[hash]);
}

// Quita todos los baneos de audio: huellas (fp:*) y hashes de archivo de sonido. Devuelve cuántos quitó.
function desbanearAudios(audioShas) {
  const esAudio = h => h.startsWith('fp:') || audioShas.has(h);
  const retirados = new Set();
  for (const h of Object.keys(U.bannedStickers)) if (esAudio(h)) { delete U.bannedStickers[h]; retirados.add(h); }
  for (const g of Object.keys(porGrupo)) {
    for (const h of Object.keys(porGrupo[g])) if (esAudio(h)) { delete porGrupo[g][h]; retirados.add(h); }
  }
  for (const c of Object.keys(porComunidad)) {
    for (const h of Object.keys(porComunidad[c])) if (esAudio(h)) { delete porComunidad[c][h]; retirados.add(h); }
  }
  guardarComunidades();
  U.saveJSON('bannedStickers.json', U.bannedStickers);
  guardarGrupos();
  return retirados.size;
}

function todosLosBaneados() {
  return new Set([...Object.keys(U.bannedStickers), ...Object.values(porGrupo).flatMap(g => Object.keys(g)), ...Object.values(porComunidad).flatMap(c => Object.keys(c))]);
}

// Hashes que aplican en un grupo: globales no levantados allí + los baneados por ese grupo
function listarEn(groupJid) {
  const globales = Object.keys(U.bannedStickers).filter(h => entradaEn(groupJid, h));
  const comunidad = U.comunidadCacheada(groupJid);
  return [...new Set([...globales, ...Object.keys(porComunidad[comunidad] || {}), ...Object.keys(porGrupo[groupJid] || {})])];
}

function listarGlobales() {
  return Object.keys(U.bannedStickers);
}

function listarComunidad(comunidad) {
  return Object.keys(porComunidad[comunidad] || {});
}

function banearComunidad(comunidad, hashes, entrada) {
  porComunidad[comunidad] = porComunidad[comunidad] || {};
  for (const h of hashes) porComunidad[comunidad][h] = entrada;
  guardarComunidades();
}

function desbanearComunidad(comunidad, hashes) {
  for (const h of hashes) delete porComunidad[comunidad]?.[h];
  guardarComunidades();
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
  const comunidad = U.comunidadCacheada(groupJid);
  const globales = hashes.filter(h => U.bannedStickers[h] || (comunidad && porComunidad[comunidad]?.[h]));
  if (globales.length) levantados[groupJid] = [...new Set([...(levantados[groupJid] || []), ...globales])];
  guardarGrupos();
  guardarLevantados();
  return { quitadoDelGrupo, levantadoGlobal: globales.length > 0 };
}

// Dónde están baneados estos hashes (los de un mismo sticker o audio)
function alcance(hashes) {
  const con = mapa => Object.keys(mapa).filter(k => hashes.some(h => mapa[k][h]));
  const comunidades = con(porComunidad), grupos = con(porGrupo);
  const entradas = hashes.flatMap(h => [U.bannedStickers[h], ...comunidades.map(c => porComunidad[c][h]), ...grupos.map(g => porGrupo[g][h])]);
  return {
    global: hashes.some(h => !!U.bannedStickers[h]), comunidades, grupos,
    excepciones: Object.keys(levantados).filter(g => hashes.some(h => levantados[g].includes(h))),
    aviso: !entradas.some(e => e?.nowarn),
  };
}

// Deja estos hashes baneados exactamente donde se indica
function ajustar(hashes, { global, comunidades, grupos, excepciones }, entrada) {
  const poner = (mapa, ids) => {
    for (const id of ids) mapa[id] ||= {};
    for (const id of Object.keys(mapa)) for (const h of hashes) if (ids.includes(id)) mapa[id][h] = entrada; else delete mapa[id][h];
  };
  for (const h of hashes) if (global) U.bannedStickers[h] = entrada; else delete U.bannedStickers[h];
  poner(porComunidad, comunidades);
  poner(porGrupo, grupos);
  for (const g of new Set([...Object.keys(levantados), ...excepciones])) {
    levantados[g] = [...(levantados[g] || []).filter(h => !hashes.includes(h)), ...(excepciones.includes(g) ? hashes : [])];
  }
  U.saveJSON('bannedStickers.json', U.bannedStickers);
  guardarComunidades();
  guardarGrupos();
  guardarLevantados();
}

module.exports = {
  alcance, ajustar,
  entradaEn, estaBaneadoEnAlgunLado, todosLosBaneados, listarEn, listarGlobales, listarComunidad, desbanearAudios,
  banearGlobal, desbanearGlobal, banearGrupo, desbanearGrupo, banearComunidad, desbanearComunidad,
};
