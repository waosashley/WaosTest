const sharp = require('sharp');
const AdmZip = require('adm-zip');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const AudioSticker = require('../lib/audiosticker');

const MAX_FOTOGRAMAS = 150;
const TTL = 10 * 60 * 1000;
const USO = 'Uso: responde a un sticker con *!robarsticker*. Te dejaré elegir: 1 (fotogramas al privado), 2 (zip aquí) o 3 (cancelar).';
const MENU = '🧲 *¿Cómo quieres el sticker?*\n' +
  '1️⃣ Fotogramas al privado\n' +
  '2️⃣ Zip aquí en el chat\n' +
  '3️⃣ Cancelar\n' +
  'Responde *1*, *2* o *3* (válido 10 min).';

// Sticker pendiente de elegir opción por "grupo:usuario": { datos, ts }
const pendientes = new Map();

function pendienteVigente(clave) {
  const p = pendientes.get(clave);
  if (p && Date.now() - p.ts < TTL) return p;
  pendientes.delete(clave);
  return null;
}

async function descargar(media, tipo) {
  const stream = await downloadContentFromMessage(media, tipo);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Descarga el webp y, si el sticker tiene sonido, también su audio. La copia citada casi nunca trae el audio,
// así que primero se busca el guardado por fileSha256 (cuando el sticker llegó directo al grupo).
async function cargarSticker(sticker) {
  const buffer = await descargar(sticker, 'sticker');
  const guardado = AudioSticker.leerAudioSticker(U.hashToHex(sticker.fileSha256))?.ogg;
  const ogg = guardado || (sticker.audioMessage ? await descargar(sticker.audioMessage, 'audio') : null);
  return { buffer, ogg };
}

// Separa un sticker (estático o animado) en PNG por fotograma
async function extraerFotogramas(buffer) {
  const { pages = 1 } = await sharp(buffer, { animated: true }).metadata();
  const total = Math.min(pages, MAX_FOTOGRAMAS);
  const fotogramas = [];
  for (let p = 0; p < total; p++) {
    fotogramas.push(await sharp(buffer, { animated: true, page: p, pages: 1 }).png().toBuffer());
  }
  return { fotogramas, recortado: pages > MAX_FOTOGRAMAS };
}

// Opción 1: fotogramas y audio (si lo tiene) al privado. Opción 2: todo en un zip en el chat.
async function entregar({ sock, msg, groupJid, senderJid, reply }, { buffer, ogg }, opcion) {
  let extraccion;
  try {
    extraccion = await extraerFotogramas(buffer);
  } catch (e) {
    console.error('[ROBARSTICKER]', e);
    return reply({ text: '❌ No pude extraer los fotogramas de ese sticker.' });
  }

  const { fotogramas } = extraccion;

  if (opcion === '1') {
    for (const png of fotogramas) {
      await sock.sendMessage(senderJid, { image: png });
    }
    if (ogg) await sock.sendMessage(senderJid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: false });
    return;
  }

  const zip = new AdmZip();
  fotogramas.forEach((png, i) => zip.addFile(`fotograma_${String(i + 1).padStart(3, '0')}.png`, png));
  if (ogg) zip.addFile('audio.ogg', ogg);
  await sock.sendMessage(groupJid, {
    document: zip.toBuffer(),
    mimetype: 'application/zip',
    fileName: 'sticker_fotogramas.zip',
  }, { quoted: msg });
}

module.exports = {
  name: 'robarsticker',
  public: true,
  // Respuesta plana 1/2/3 del usuario que tiene el menú abierto (sin prefijo)
  checkAnswer: async (sock, groupJid, senderJid, msg, text) => {
    const opcion = (text || '').trim();
    if (!['1', '2', '3'].includes(opcion)) return false;
    const clave = `${groupJid}:${senderJid}`;
    const pendiente = pendienteVigente(clave);
    if (!pendiente) return false;
    pendientes.delete(clave);
    const ctx = { sock, msg, groupJid, senderJid, reply: c => sock.sendMessage(groupJid, c, { quoted: msg }) };
    if (opcion === '3') await ctx.reply({ text: '🚫 Cancelado.' });
    else await entregar(ctx, pendiente.datos, opcion);
    return true;
  },
  run: async (ctx) => {
    const { sock, msg, groupJid, senderJid, args, reply } = ctx;
    const opcion = (args || [])[0];
    if (opcion !== undefined && !['1', '2', '3'].includes(opcion)) return reply({ text: USO });
    const clave = `${groupJid}:${senderJid}`;
    const sticker = AudioSticker.obtenerStickerMessage(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage);

    // Sin sticker citado: usa el que quedó pendiente tras el menú
    if (!sticker?.fileSha256) {
      const pendiente = pendienteVigente(clave);
      if (!pendiente || opcion === undefined) return reply({ text: pendiente ? MENU : USO });
      pendientes.delete(clave);
      if (opcion === '3') return reply({ text: '🚫 Cancelado.' });
      return entregar(ctx, pendiente.datos, opcion);
    }

    if (opcion === '3') {
      pendientes.delete(clave);
      return reply({ text: '🚫 Cancelado.' });
    }

    let datos;
    try {
      datos = await cargarSticker(sticker);
    } catch (e) {
      console.error('[ROBARSTICKER] descarga', e);
      return reply({ text: '❌ No pude descargar ese sticker.' });
    }

    if (opcion === undefined) {
      pendientes.set(clave, { datos, ts: Date.now() });
      return reply({ text: MENU });
    }
    pendientes.delete(clave);
    return entregar(ctx, datos, opcion);
  },
};
