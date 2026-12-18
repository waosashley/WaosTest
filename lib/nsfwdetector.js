const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');
const Stellarwa = require('./stellarwa');
const Alertas = require('./alertas');

// Activación por grupo: data/nsfwDetector.json
const activos = U.loadJSON('nsfwDetector.json', {});
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_CACHE = 2000;
// Mismo formato que STICKER_WARN_TEMPLATE; vacío = borrar sin #warn
const NSFW_WARN_TEMPLATE = process.env.NSFW_WARN_TEMPLATE ?? '#warn @{user} Contenido +18 - Moderación Automatica';
// sha256 del archivo -> true si es +18; evita repetir llamadas a la API con el mismo medio
const cache = new Map();

function setActivo(groupJid, activo) {
  if (activo) activos[groupJid] = true;
  else delete activos[groupJid];
  U.saveJSON('nsfwDetector.json', activos);
}

function estaActivo(groupJid) {
  return !!activos[groupJid];
}

// Excepciones globales (todos los grupos): data/nsfwExcepciones.json -> { sha256: { tipo, fecha } }
const excepciones = U.loadJSON('nsfwExcepciones.json', {});

function guardarExcepciones() {
  U.saveJSON('nsfwExcepciones.json', excepciones);
}

function esExcepcion(hash) {
  return !!excepciones[hash];
}

function listaExcepciones() {
  return Object.entries(excepciones).map(([hash, datos]) => ({ hash, ...datos }));
}

function añadirExcepcion(hash, tipo) {
  excepciones[hash] = { tipo, fecha: new Date().toISOString() };
  guardarExcepciones();
}

function quitarExcepcion(hash) {
  if (!esExcepcion(hash)) return false;
  delete excepciones[hash];
  guardarExcepciones();
  return true;
}

function medioDe(message) {
  let m = message;
  while (m && (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension)) {
    m = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension).message;
  }
  if (!m) return null;
  if (m.imageMessage) return { media: m.imageMessage, tipo: 'image', nombre: 'imagen.jpg', mimetype: m.imageMessage.mimetype || 'image/jpeg' };
  if (m.stickerMessage) return { media: m.stickerMessage, tipo: 'sticker', nombre: 'sticker.webp', mimetype: 'image/webp' };
  if (m.videoMessage) return { media: m.videoMessage, tipo: 'video', nombre: 'video.mp4', mimetype: m.videoMessage.mimetype || 'video/mp4' };
  if (m.documentMessage?.mimetype?.startsWith('image/')) return { media: m.documentMessage, tipo: 'document', nombre: m.documentMessage.fileName || 'documento', mimetype: m.documentMessage.mimetype };
  return null;
}

async function descargar(media, tipo) {
  const stream = await downloadContentFromMessage(media, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

async function esNsfw(buffer, { nombre, mimetype }) {
  const hash = U.sha256Hex(buffer);
  if (cache.has(hash)) return cache.get(hash);
  const json = await Stellarwa.enviarArchivo('/nsfw/detect', buffer, { nombre, mimetype, params: { method: 'local' } });
  const resultado = json.analysis?.is_nsfw === true;
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(hash, resultado);
  return resultado;
}

// Borra la foto, sticker, GIF o vídeo si la API lo marca como +18; true si se borró.
// Se exime a admins y owners. Si la API falla, el mensaje no se borra y el error sube al llamador.
async function procesar(sock, msg, groupJid, senderJid) {
  if (!estaActivo(groupJid)) return false;
  const info = medioDe(msg.message);
  if (!info) return false;
  if (U.isBotOwner(senderJid, msg.key.participantAlt)) return false;
  if (await U.isSenderAdmin(sock, groupJid, senderJid).catch(() => false)) return false;
  if (Number(String(info.media.fileLength ?? 0)) > MAX_BYTES) return false;

  const buffer = await descargar(info.media, info.tipo);
  if (esExcepcion(U.sha256Hex(buffer))) return false;
  if (!(await esNsfw(buffer, info))) return false;
  if (Alertas.MODO_BORRADO === 'alerta') {
    const falso = { display_text: '✅ Falso positivo', id: `!nd falso ${info.tipo} ${U.sha256Hex(buffer)}` };
    await Alertas.borrarConAlerta(sock, msg, groupJid, senderJid, 'ha enviado este mensaje y se borró porque se reconoció como "nsfw"', falso);
    return true;
  }
  if (NSFW_WARN_TEMPLATE && !U.stickerWarnsOff[groupJid]) {
    await sock.sendMessage(groupJid, {
      text: NSFW_WARN_TEMPLATE.replaceAll('{user}', U.userNum(senderJid)),
      mentions: [senderJid],
    }).catch(e => console.error('[NSFW-WARN]', e.message));
  }
  return true;
}

// Descarga el primer medio (foto, sticker, GIF, vídeo o imagen en documento) de un mensaje y devuelve su sha256 y tipo; null si no hay medio.
async function hashDeMedio(message) {
  const info = medioDe(message);
  if (!info) return null;
  const buffer = await descargar(info.media, info.tipo);
  return { hash: U.sha256Hex(buffer), tipo: info.tipo };
}

// Diagnóstico sin borrar nada: indica si el medio está en las excepciones y qué dice la API.
async function diagnosticar(message) {
  const info = medioDe(message);
  if (!info) return null;
  const buffer = await descargar(info.media, info.tipo);
  const hash = U.sha256Hex(buffer);
  return { hash, tipo: info.tipo, excepcion: esExcepcion(hash), nsfw: await esNsfw(buffer, info) };
}

module.exports = {
  setActivo, estaActivo, procesar,
  esExcepcion, listaExcepciones, añadirExcepcion, quitarExcepcion, hashDeMedio, diagnosticar,
};
