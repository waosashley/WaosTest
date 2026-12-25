const U = require('./utils');

// Mismo modelo que stickerbans, para imágenes normales.
// Baneos globales: bannedImages.json (los de la dueña). Por grupo: groupBannedImages.json (admins).
// levantadas: globales que un admin desbaneó solo en ese grupo (groupUnbannedImages.json).
const globales = U.loadJSON('bannedImages.json', {}); // { [hash]: true | { nowarn: true } }
const porGrupo = U.loadJSON('groupBannedImages.json', {}); // { [groupJid]: { [hash]: entrada } }
const levantadas = U.loadJSON('groupUnbannedImages.json', {}); // { [groupJid]: [hash] }

const guardarGlobales = () => U.saveJSON('bannedImages.json', globales);
const guardarGrupos = () => U.saveJSON('groupBannedImages.json', porGrupo);
const guardarLevantadas = () => U.saveJSON('groupUnbannedImages.json', levantadas);

function entradaEn(groupJid, hash) {
  if (!hash) return null;
  if (groupJid && porGrupo[groupJid]?.[hash]) return porGrupo[groupJid][hash];
  if (groupJid && levantadas[groupJid]?.includes(hash)) return null;
  return globales[hash] || null;
}

function hayBaneos() {
  return Object.keys(globales).length > 0 || Object.values(porGrupo).some(g => Object.keys(g).length > 0);
}

function estaBaneadoEnAlgunLado(hash) {
  return !!globales[hash] || Object.values(porGrupo).some(g => !!g[hash]);
}

function todosLosBaneados() {
  return new Set([...Object.keys(globales), ...Object.values(porGrupo).flatMap(g => Object.keys(g))]);
}

function listarEn(groupJid) {
  const heredadas = Object.keys(globales).filter(h => entradaEn(groupJid, h));
  return [...new Set([...heredadas, ...Object.keys(porGrupo[groupJid] || {})])];
}

function banearGlobal(hashes, entrada) {
  for (const h of hashes) {
    globales[h] = entrada;
    for (const g of Object.keys(levantadas)) levantadas[g] = levantadas[g].filter(x => x !== h);
  }
  guardarGlobales();
  guardarLevantadas();
}

function desbanearGlobal(hashes) {
  for (const h of hashes) {
    delete globales[h];
    for (const g of Object.keys(levantadas)) levantadas[g] = levantadas[g].filter(x => x !== h);
  }
  guardarGlobales();
  guardarLevantadas();
}

function banearGrupo(groupJid, hashes, entrada) {
  porGrupo[groupJid] = porGrupo[groupJid] || {};
  for (const h of hashes) porGrupo[groupJid][h] = entrada;
  if (levantadas[groupJid]) levantadas[groupJid] = levantadas[groupJid].filter(x => !hashes.includes(x));
  guardarGrupos();
  guardarLevantadas();
}

// Quita el baneo de este grupo. Si la imagen es global, queda levantada solo aquí.
function desbanearGrupo(groupJid, hashes) {
  const quitadoDelGrupo = hashes.some(h => porGrupo[groupJid]?.[h]);
  for (const h of hashes) delete porGrupo[groupJid]?.[h];
  const heredados = hashes.filter(h => globales[h]);
  if (heredados.length) levantadas[groupJid] = [...new Set([...(levantadas[groupJid] || []), ...heredados])];
  guardarGrupos();
  guardarLevantadas();
  return { quitadoDelGrupo, levantadoGlobal: heredados.length > 0 };
}

// Dónde está baneada una imagen (mismo formato que stickerbans, sin comunidades)
function alcance(hashes) {
  const grupos = Object.keys(porGrupo).filter(g => hashes.some(h => porGrupo[g][h]));
  const entradas = hashes.flatMap(h => [globales[h], ...grupos.map(g => porGrupo[g][h])]);
  return {
    global: hashes.some(h => !!globales[h]), comunidades: [], grupos,
    excepciones: Object.keys(levantadas).filter(g => hashes.some(h => levantadas[g].includes(h))),
    aviso: !entradas.some(e => e?.nowarn),
  };
}

// Deja estas imágenes baneadas exactamente donde se indica
function ajustar(hashes, { global, grupos, excepciones }, entrada) {
  for (const g of grupos) porGrupo[g] ||= {};
  for (const h of hashes) {
    if (global) globales[h] = entrada; else delete globales[h];
    for (const g of Object.keys(porGrupo)) if (grupos.includes(g)) porGrupo[g][h] = entrada; else delete porGrupo[g][h];
  }
  for (const g of new Set([...Object.keys(levantadas), ...excepciones])) {
    levantadas[g] = [...(levantadas[g] || []).filter(h => !hashes.includes(h)), ...(excepciones.includes(g) ? hashes : [])];
  }
  guardarGlobales();
  guardarGrupos();
  guardarLevantadas();
}

module.exports = {
  alcance, ajustar,
  entradaEn, hayBaneos, estaBaneadoEnAlgunLado, todosLosBaneados, listarEn,
  banearGlobal, desbanearGlobal, banearGrupo, desbanearGrupo,
};
