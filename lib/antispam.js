const U = require('./utils');

// Estado por grupo: { [groupJid]: { enabled: boolean } }. Encendido por defecto.
const grupos = U.loadJSON('antispam.json', {});

const AVISO = 5;
const EXPULSION = 10;

// Racha de mensajes idénticos seguidos por usuario: { [groupJid:senderJid]: { texto, veces } }. Solo en memoria.
const rachas = new Map();
// Claves de los últimos mensajes de cada usuario en cada grupo, para borrarlos al expulsarlo. Solo en memoria.
const MAX_MENSAJES_POR_USUARIO = 200;
const mensajesPorUsuario = new Map();

function estado(groupJid) {
  return { enabled: grupos[groupJid]?.enabled !== false };
}

function guardar(groupJid, enabled) {
  grupos[groupJid] = { enabled };
  U.saveJSON('antispam.json', grupos);
}

function esAdmin(p) {
  return p?.admin === 'admin' || p?.admin === 'superadmin';
}

function esMismoUsuario(p, jid) {
  const num = U.userNum(jid);
  return U.userNum(p.id) === num || U.userNum(p.lid) === num;
}

function botEsAdmin(sock, meta) {
  const yo = [sock.user?.id, sock.user?.lid].map(U.userNum).filter(Boolean);
  return meta.participants.some(p => esAdmin(p) && (yo.includes(U.userNum(p.id)) || yo.includes(U.userNum(p.lid))));
}

// Expulsa de la comunidad si el bot es admin de ella; si no, solo del grupo.
async function expulsar(sock, groupJid, meta, senderJid) {
  const comunidad = meta.linkedParent || (meta.isCommunity ? groupJid : null);
  if (comunidad) {
    try {
      const cmeta = await sock.communityMetadata(comunidad);
      if (botEsAdmin(sock, cmeta)) {
        await sock.communityParticipantsUpdate(comunidad, [senderJid], 'remove');
        return;
      }
    } catch (e) {
      console.error('[ANTISPAM] comunidad:', e.message);
    }
  }
  await sock.groupParticipantsUpdate(groupJid, [senderJid], 'remove');
}

function registrar(msg, groupJid, senderJid) {
  const clave = `${groupJid}:${senderJid}`;
  const keys = mensajesPorUsuario.get(clave) || [];
  keys.push(msg.key);
  if (keys.length > MAX_MENSAJES_POR_USUARIO) keys.shift();
  mensajesPorUsuario.set(clave, keys);
}

async function borrarMensajes(sock, groupJid, senderJid) {
  const clave = `${groupJid}:${senderJid}`;
  const keys = mensajesPorUsuario.get(clave) || [];
  mensajesPorUsuario.delete(clave);
  for (const key of keys) {
    await sock.sendMessage(groupJid, { delete: key }).catch(e => console.error('[ANTISPAM] borrar:', e.message));
  }
}

async function procesar(sock, msg, groupJid, senderJid, texto) {
  if (!texto || !estado(groupJid).enabled) return;
  if (U.isBotOwner(senderJid, msg.key.participantAlt)) return;

  const clave = `${groupJid}:${senderJid}`;
  const previo = rachas.get(clave);
  const racha = previo && previo.texto === texto
    ? { texto, veces: previo.veces + 1 }
    : { texto, veces: 1 };
  rachas.set(clave, racha);

  if (racha.veces < AVISO) return;

  // Sin ser admin del grupo el antispam queda desactivado: no avisa ni expulsa
  let meta;
  try { meta = await sock.groupMetadata(groupJid); }
  catch (e) { return; }
  if (!botEsAdmin(sock, meta)) return;
  if (meta.participants.some(p => esMismoUsuario(p, senderJid) && esAdmin(p))) return;

  const usuario = U.userNum(senderJid);

  if (racha.veces === AVISO) {
    await sock.sendMessage(groupJid, {
      text: `⚠️ @${usuario}, deja de repetir el mismo mensaje. Si sigues, serás expulsado por la protección anti spam.`,
      mentions: [senderJid],
    }).catch(e => console.error('[ANTISPAM] aviso:', e.message));
    return;
  }

  if (racha.veces >= EXPULSION) {
    rachas.delete(clave);
    try {
      await expulsar(sock, groupJid, meta, senderJid);
    } catch (e) {
      console.error('[ANTISPAM] expulsión:', e.message);
      return;
    }
    await borrarMensajes(sock, groupJid, senderJid);
    // Menciona a los admins sin texto visible: les llega la notificación sin etiquetas en el mensaje
    const admins = meta.participants.filter(esAdmin).map(p => p.id);
    await sock.sendMessage(groupJid, {
      text: '🚫 Usuario expulsado por la protección anti spam.',
      mentions: admins,
    }).catch(e => console.error('[ANTISPAM] aviso expulsión:', e.message));
  }
}

module.exports = { estado, guardar, registrar, procesar };
