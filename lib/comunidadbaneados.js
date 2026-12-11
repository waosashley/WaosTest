const U = require('./utils');

// Usuarios baneados de una comunidad (expulsados con !kickc): { [comunidadJid]: { [número]: true } }
const ARCHIVO = 'comunidadBaneados.json';
const baneados = U.loadJSON(ARCHIVO, {});

function banear(comunidad, nums) {
  const lista = { ...(baneados[comunidad] || {}) };
  for (const n of nums.filter(Boolean).map(U.userNum)) lista[n] = true;
  baneados[comunidad] = lista;
  U.saveJSON(ARCHIVO, baneados);
}

async function numerosDe(sock, ...jids) {
  const nums = new Set();
  for (const jid of jids.filter(Boolean)) {
    for (const j of await U.jidsDeUsuario(sock, jid)) nums.add(U.userNum(j));
  }
  return [...nums];
}

// Evento de Baileys: si un baneado vuelve a entrar a la comunidad, se le expulsa de nuevo
async function manejarEvento(sock, { id, participants, action }) {
  if (action !== 'add') return;
  const comunidad = await U.comunidadDe(sock, id).catch(() => null);
  if (!comunidad || !baneados[comunidad]) return;
  for (const p of participants) {
    const jid = typeof p === 'string' ? p : p.id;
    if (!jid) continue;
    const datos = typeof p === 'string' ? {} : p;
    if (U.isBotOwner(jid, datos.lid, datos.phoneNumber)) continue;
    const nums = await numerosDe(sock, jid, datos.lid, datos.phoneNumber);
    if (!nums.some(n => baneados[comunidad][n])) continue;
    try {
      await sock.communityParticipantsUpdate(comunidad, [jid], 'remove');
      console.log('[COMUNIDAD-BANEADO] expulsado al volver:', jid);
    } catch (e) {
      console.error('[COMUNIDAD-BANEADO]', e.message);
    }
  }
}

module.exports = { banear, numerosDe, manejarEvento };
