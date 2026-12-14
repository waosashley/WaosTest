const U = require('./utils');

// Activación por grupo: data/noViewOnceSteal.json
const activos = U.loadJSON('noViewOnceSteal.json', {});
const COMANDO_S = /^[.#!]s(\s|$)/i;
const CADUCIDAD_MS = 10 * 60 * 1000;

// Estado por id de mensaje (comando o imagen original): { noAutorizado, autorizado, expira }
const seguimiento = new Map();

function setActivo(groupJid, activo) {
  if (activo) activos[groupJid] = true;
  else delete activos[groupJid];
  U.saveJSON('noViewOnceSteal.json', activos);
}

function estaActivo(groupJid) {
  return !!activos[groupJid];
}

// Desenvuelve efímeros y ver una vez; true si el mensaje citado es una imagen o vídeo de ver una vez
function esViewOnce(mensaje) {
  let m = mensaje;
  while (m?.ephemeralMessage || m?.viewOnceMessage || m?.viewOnceMessageV2 || m?.viewOnceMessageV2Extension) {
    m = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension).message;
  }
  return !!(m && (m.imageMessage || m.videoMessage) && mensaje !== m);
}

function registrar(clave, datos) {
  const previo = seguimiento.get(clave) || {};
  seguimiento.set(clave, { ...previo, ...datos, expira: Date.now() + CADUCIDAD_MS });
}

function vigente(clave) {
  const e = seguimiento.get(clave);
  if (!e) return null;
  if (e.expira < Date.now()) { seguimiento.delete(clave); return null; }
  return e;
}

// Comprueba si el emisor del comando es quien envió la imagen de ver una vez (compara todas las formas del JID: número y LID)
async function esAutor(sock, emisores, autorJid) {
  if (!autorJid) return false;
  const aComparar = new Set((await U.jidsDeUsuario(sock, autorJid)).map(U.userNum));
  return emisores.map(U.userNum).some(n => n && aComparar.has(n));
}

// Devuelve true si el mensaje fue un sticker resultante de un .s/#s/!s no autorizado y se borró
async function procesar(sock, msg, groupJid, text) {
  if (!estaActivo(groupJid)) return false;

  const ctxSticker = msg.message?.stickerMessage?.contextInfo
    || msg.message?.audioStickerMessage?.message?.stickerMessage?.contextInfo;
  if (ctxSticker?.stanzaId) {
    const ent = vigente(`${groupJid}:${ctxSticker.stanzaId}`);
    if (ent?.noAutorizado && !ent?.autorizado) {
      await sock.sendMessage(groupJid, { delete: msg.key }).catch(e => console.error('[NOVIEWONCE-DELETE]', e.message));
      return true;
    }
  }

  if (!COMANDO_S.test(text.trim())) return false;
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const citado = ctx?.quotedMessage;
  if (!ctx?.stanzaId || !esViewOnce(citado)) return false;

  const emisores = [U.getSenderJid(msg), msg.key.participantAlt].filter(Boolean);
  const autorizado = await esAutor(sock, emisores, ctx.participant);
  const originalId = `${groupJid}:${ctx.stanzaId}`;
  const comandoId = `${groupJid}:${msg.key.id}`;
  if (autorizado) {
    registrar(originalId, { autorizado: true });
  } else {
    registrar(comandoId, { noAutorizado: true });
    registrar(originalId, { noAutorizado: true });
  }
  return false;
}

module.exports = { setActivo, estaActivo, procesar, esViewOnce };
