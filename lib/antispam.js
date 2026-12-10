const crypto = require('crypto');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');

// Estado por grupo: { [groupJid]: { enabled: boolean } }. Encendido por defecto.
const grupos = U.loadJSON('antispam.json', {});

// Ventana por usuario: se miran sus últimos mensajes recientes, dentro de un tiempo límite.
const VENTANA = 12;
const VENTANA_MS = 3 * 60 * 1000;
// Un mismo mensaje (texto, sticker, imagen, audio, enlace…) repetido 5 veces en la ventana
const MAX_REPETIDO = 5;
// Varios tipos alternados (ej. A B C A B C…): con 6 mensajes (dos ciclos de 3 tipos) ya cuenta como spam
const MIN_INTERCALADO = 6;
const MAX_TIPOS_INTERCALADO = 3;
// Racha de mensajes repetidos dentro de la ventana: aviso al 5º, expulsión al 10º
const AVISO = 5;
const EXPULSION = 10;

// Usuarios ya avisados en su racha actual de repeticiones: { [groupJid:senderJid]: { avisado: true } }. Solo en memoria.
const rachas = new Map();
// Historial reciente por usuario: { huella, t, key }. La key sirve para borrar sus mensajes al expulsarlo. Solo en memoria.
const MAX_MENSAJES_POR_USUARIO = 200;
const historial = new Map();

// Tipos que no son mensajes de contenido y no cuentan para el antispam
const IGNORADOS = ['messageContextInfo', 'senderKeyDistributionMessage', 'reactionMessage', 'encReactionMessage', 'protocolMessage', 'pollUpdateMessage', 'keepInChatMessage'];
const MEDIA = { imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio', documentMessage: 'document', stickerMessage: 'sticker' };
const MAX_BYTES_HUELLA = 16 * 1024 * 1024;

// Mismo texto con leetspeak, espacios o puntuación: "Waos", "W4os", "W40s", "Wa0s", "W a o s" son el mismo mensaje
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '+': 't' };
function claveTexto(texto) {
  const base = U.normalizeText(texto)
    .replace(/[0-9@$!+]/g, c => LEET[c])
    .replace(/(\p{L})\1+/gu, '$1')
    .replace(/[^\p{L}\p{N}]/gu, '');
  return base || U.normalizeText(texto).replace(/\s+/g, ' ').trim();
}

// Hash del contenido en claro: el mismo archivo reenviado da la misma huella aunque WhatsApp lo recifre
async function hashMedia(contenido, tipo, msg) {
  if (Number(contenido.fileLength) > MAX_BYTES_HUELLA) return Buffer.from(contenido.fileSha256 || []).toString('hex') || msg.key.id;
  try {
    const stream = await downloadContentFromMessage(contenido, MEDIA[tipo]);
    const h = crypto.createHash('sha256');
    for await (const chunk of stream) h.update(chunk);
    return h.digest('hex');
  } catch (e) {
    return Buffer.from(contenido.fileSha256 || []).toString('hex') || msg.key.id;
  }
}

// Huella del mensaje: mismo contenido = misma huella, sea texto, sticker, imagen, audio, enlace u otro tipo
// Quita los contenedores (efímeros, ver una vez, sticker con audio…) para llegar al contenido real
const ENVOLTORIOS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'editedMessage'];
function desenvolver(mensaje) {
  let m = mensaje || {};
  for (let i = 0; i < 5; i++) {
    const envoltorio = ENVOLTORIOS.find(e => m[e]?.message);
    if (!envoltorio) break;
    m = m[envoltorio].message;
  }
  const stickerConAudio = m.audioStickerMessage?.message?.stickerMessage;
  if (stickerConAudio) return { stickerMessage: stickerConAudio };
  return m;
}

async function huellaDe(msg) {
  const m = desenvolver(msg.message);
  const tipo = Object.keys(m).find(k => !IGNORADOS.includes(k));
  if (!tipo) return null;
  const texto = m.conversation ?? m.extendedTextMessage?.text;
  if (typeof texto === 'string') return `txt:${claveTexto(texto)}`;
  if (MEDIA[tipo]) return `${tipo}:${await hashMedia(m[tipo], tipo, msg)}`;
  const json = JSON.stringify(m[tipo], (k, v) => (v?.type === 'Buffer' || v instanceof Uint8Array ? undefined : v)) || '';
  return `${tipo}:${crypto.createHash('sha256').update(json).digest('hex')}`;
}

// Spam: un mismo contenido repetido en la ventana, o pocos tipos alternados llenando la ventana.
// Devuelve cuántos mensajes de la ventana son repeticiones (0 si no es spam).
function repeticionesSpam(huellas) {
  const cuenta = new Map();
  for (const h of huellas) cuenta.set(h, (cuenta.get(h) || 0) + 1);
  const espam = Math.max(0, ...cuenta.values()) >= MAX_REPETIDO
    || (huellas.length >= MIN_INTERCALADO && cuenta.size <= MAX_TIPOS_INTERCALADO);
  if (!espam) return 0;
  let repetidos = 0;
  for (const c of cuenta.values()) if (c >= 2) repetidos += c;
  return repetidos;
}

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

async function borrarMensajes(sock, groupJid, senderJid) {
  const clave = `${groupJid}:${senderJid}`;
  const entradas = historial.get(clave) || [];
  historial.delete(clave);
  for (const { key } of entradas) {
    await sock.sendMessage(groupJid, { delete: key }).catch(e => console.error('[ANTISPAM] borrar:', e.message));
  }
}

// Jugadores de una partida activa en el grupo (cualquier minijuego): ignorados mientras dure
function enPartida(groupJid, senderJid) {
  const g = U.activeGames.get(groupJid);
  if (!g) return false;
  const jugadores = [...(g.players || []), g.player].filter(Boolean);
  return jugadores.some(j => U.userNum(j) === U.userNum(senderJid));
}

async function procesar(sock, msg, groupJid, senderJid) {
  if (!estado(groupJid).enabled) return;
  if (U.isBotOwner(senderJid, msg.key.participantAlt)) return;
  if (enPartida(groupJid, senderJid)) return;

  const huella = await huellaDe(msg).catch(() => null);
  if (!huella) return;

  const clave = `${groupJid}:${senderJid}`;
  const ahora = Date.now();
  const entradas = historial.get(clave) || [];
  entradas.push({ huella, t: ahora, key: msg.key });
  if (entradas.length > MAX_MENSAJES_POR_USUARIO) entradas.shift();
  historial.set(clave, entradas);

  const ventana = entradas.slice(-VENTANA).filter(e => ahora - e.t <= VENTANA_MS).map(e => e.huella);
  const repetidos = repeticionesSpam(ventana);
  if (!repetidos) {
    rachas.delete(clave);
    return;
  }
  if (repetidos < AVISO) return;

  // Sin ser admin del grupo el antispam queda desactivado: no avisa ni expulsa
  let meta;
  try { meta = await sock.groupMetadata(groupJid); }
  catch (e) { return; }
  if (!botEsAdmin(sock, meta)) return;
  if (meta.participants.some(p => esMismoUsuario(p, senderJid) && esAdmin(p))) return;

  const usuario = U.userNum(senderJid);

  if (repetidos >= EXPULSION) {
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
    return;
  }

  if (rachas.get(clave)?.avisado) return;
  rachas.set(clave, { avisado: true });
  await sock.sendMessage(groupJid, {
    text: `⚠️ @${usuario}, deja de repetir mensajes. Si sigues, serás expulsado por la protección anti spam.`,
    mentions: [senderJid],
  }).catch(e => console.error('[ANTISPAM] aviso:', e.message));
}

module.exports = { estado, guardar, procesar };
