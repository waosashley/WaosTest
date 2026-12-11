const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { obtenerStickerMessage, buscarAudioProfundo, leerAudioSticker } = require('../lib/audiosticker');

const execFileAsync = promisify(execFile);
const USO = 'Uso: responde a un sticker con audio con *!tomp3*';

async function bufferDe(media, tipo) {
  const stream = await downloadContentFromMessage(media, tipo);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Obtiene el OGG del sticker: 1) audio incrustado en el mensaje citado; 2) respaldo local por hash del webp (lo genera !sa).
async function audioDelSticker(quoted) {
  const embebido = buscarAudioProfundo(quoted);
  if (embebido) return { ogg: await bufferDe(embebido, 'audio') };

  const sticker = obtenerStickerMessage(quoted) || buscarStickerProfundo(quoted);
  if (!sticker) return null;
  const webp = await U.downloadStickerBuffer(sticker);
  const respaldo = leerAudioSticker(U.sha256Hex(webp));
  return respaldo ? { ogg: respaldo.ogg } : null;
}

// Estructura de claves del mensaje citado (sin datos binarios), para diagnosticar stickers que no dan audio.
function esquema(obj, profundidad = 0) {
  if (!obj || typeof obj !== 'object' || profundidad > 4) return typeof obj;
  const salida = {};
  for (const [k, v] of Object.entries(obj)) {
    salida[k] = v && typeof v === 'object' && !(v instanceof Uint8Array) ? esquema(v, profundidad + 1) : (v instanceof Uint8Array ? 'bytes' : typeof v);
  }
  return salida;
}

function buscarStickerProfundo(obj, profundidad = 0) {
  if (!obj || typeof obj !== 'object' || profundidad > 8) return null;
  if (obj.stickerMessage?.fileSha256) return obj.stickerMessage;
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') {
      const hallado = buscarStickerProfundo(v, profundidad + 1);
      if (hallado) return hallado;
    }
  }
  return null;
}

// Extrae el audio de un sticker con sonido (creado con !sa) y lo envía como MP3.
module.exports = {
  name: 'tomp3',
  public: true,
  run: async ({ sock, msg, groupJid, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo || msg.message?.stickerMessage?.contextInfo;
    const quoted = ctx?.quotedMessage;
    if (!quoted) return reply({ text: USO });

    const id = crypto.randomBytes(6).toString('hex');
    const inPath = path.join(U.TMP_DIR, `${id}_in.ogg`);
    const outPath = path.join(U.TMP_DIR, `${id}_out.mp3`);
    try {
      const audio = await audioDelSticker(quoted);
      if (!audio) {
        console.error('[TOMP3-ESQUEMA]', JSON.stringify(esquema(quoted)));
        return reply({ text: '❌ No encontré audio en ese sticker. Si fue creado con !sa, avisa a la owner para revisar el log.' });
      }
      fs.writeFileSync(inPath, audio.ogg);
      await execFileAsync('ffmpeg', ['-y', '-i', inPath, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', '-f', 'mp3', outPath]);
      await sock.sendMessage(groupJid, {
        audio: fs.readFileSync(outPath),
        mimetype: 'audio/mpeg',
        fileName: `sticker_${id}.mp3`,
      }, { quoted: msg });
    } catch (e) {
      console.error('[TOMP3]', e);
      return reply({ text: '❌ No se pudo extraer el audio del sticker.' });
    } finally {
      for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
    }
  },
};
