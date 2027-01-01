const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

// Fotos, vídeos y audios de una sola vista de cualquiera, para que cualquiera los abra con !view.
// Viven solo en memoria: los últimos MAXIMO, durante una hora.
const MAXIMO = 50, CADUCA_MS = 60 * 60 * 1000, MAX_BYTES = 25 * 1024 * 1024;
const CAJAS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];
const MEDIOS = { imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio' };
const guardados = new Map(); // id del mensaje → { hasta, listo: Promise<{ tipo, mimetype, buffer } | null> }

function unaVez(mensaje) {
  let m = mensaje, caja = false;
  for (let c; m && (c = CAJAS.find(x => m[x])); m = m[c].message) caja ||= c.startsWith('viewOnce');
  const k = Object.keys(MEDIOS).find(x => m?.[x]);
  return k && (caja || m[k].viewOnce) ? { tipo: MEDIOS[k], media: m[k] } : null;
}

async function bajar({ tipo, media }) {
  const partes = [];
  let total = 0;
  for await (const parte of await downloadContentFromMessage(media, tipo)) {
    if ((total += parte.length) > MAX_BYTES) return null;
    partes.push(parte);
  }
  return { tipo, mimetype: media.mimetype, buffer: Buffer.concat(partes) };
}

// yo: las identidades de la cuenta del subbot (los suyos se guardaban antes; ahora solo entra lo recibido)
function registrar(msg, { yo = null, descargar = bajar } = {}) {
  const k = msg.key;
  if (k.fromMe) return false;
  const v = unaVez(msg.message);
  if (!v?.media.mediaKey?.length || Number(v.media.fileLength || 0) > MAX_BYTES) return false;
  const listo = descargar(v).catch(e => { console.error('[VIEW]', e.message); return null; });
  guardados.set(k.id, { hasta: Date.now() + CADUCA_MS, listo });
  setTimeout(() => guardados.delete(k.id), CADUCA_MS).unref();
  while (guardados.size > MAXIMO) guardados.delete(guardados.keys().next().value);
  return true;
}

async function buscar(id) {
  const g = guardados.get(id);
  return g && g.hasta > Date.now() ? g.listo : null;
}

// El contextInfo del mensaje, donde esté (cita de texto, sticker, documento…)
const contexto = msg => msg.message?.extendedTextMessage?.contextInfo
  || msg.message?.stickerMessage?.contextInfo
  || msg.message?.audioStickerMessage?.message?.stickerMessage?.contextInfo
  || msg.message?.documentMessage?.contextInfo
  || null;

// El media de un CITADO de una sola vista: primero la caché (ya descargado), si no el propio nodo citado.
// Devuelve { tipo, mimetype, buffer } o null; para !s y !sa cuando viewonce está activo.
async function deCitado(ctx, descargar = bajar) {
  const v = unaVez(ctx?.quotedMessage);
  if (!v) return null;
  if (ctx.stanzaId) {
    const g = await buscar(ctx.stanzaId).catch(() => null);
    if (g) return g;
  }
  return descargar(v).catch(e => { console.error('[VIEW-CITADO]', e.message); return null; });
}

module.exports = { registrar, buscar, unaVez, contexto, deCitado };
