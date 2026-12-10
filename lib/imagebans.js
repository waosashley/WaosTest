const U = require('./utils');

// Imágenes recientes por grupo, para encontrar las del mismo álbum (WhatsApp las envía como mensajes separados). Solo en memoria.
const MAX_RECIENTES = 50;
const VENTANA_ALBUM_MS = 15 * 1000;
const recientes = new Map();

function recordar(msg, groupJid, senderJid) {
  const imagen = msg.message?.imageMessage;
  if (!imagen) return;
  const lista = recientes.get(groupJid) || [];
  lista.push({ id: msg.key.id, sender: senderJid, t: Date.now(), imagen });
  if (lista.length > MAX_RECIENTES) lista.shift();
  recientes.set(groupJid, lista);
}

// Imágenes del mismo álbum que la citada: del mismo usuario y enviadas en la misma ventana de tiempo
function delAlbum(groupJid, idCitado) {
  const lista = recientes.get(groupJid) || [];
  const base = lista.find(e => e.id === idCitado);
  if (!base) return [];
  return lista.filter(e => e.sender === base.sender && Math.abs(e.t - base.t) <= VENTANA_ALBUM_MS).map(e => e.imagen);
}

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

module.exports = {
  entradaEn, hayBaneos, estaBaneadoEnAlgunLado, todosLosBaneados, listarEn,
  banearGlobal, desbanearGlobal, banearGrupo, desbanearGrupo, recordar, delAlbum,
};
