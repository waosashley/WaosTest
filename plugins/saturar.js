const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const USO = 'Uso: responde a un audio con *!saturar <número>* (ej. !saturar 50)';

// Se limitan los dígitos para que la ganancia nunca se desborde a Infinity.
const NIVEL_VALIDO = /^[1-9]\d{0,5}$/;

async function ejecutarSaturacion(inPath, nivel) {
  const outPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_out.ogg`);
  try {
    // Cada nivel sube 3 dB la ganancia y luego la recorta suavemente: a más nivel, más distorsión.
    await ff.runFFmpeg([
      '-i', inPath, '-vn',
      '-af', `volume=${nivel * 3}dB,asoftclip=type=tanh`,
      '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1',
      '-f', 'ogg', outPath,
    ], '-');
    return fs.readFileSync(outPath);
  } finally {
    try { fs.unlinkSync(outPath); } catch (e) {}
  }
}

// Devuelve el OGG saturado de un medio de audio descargable de WhatsApp
async function saturarMedia(media, nivel) {
  const inPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_in${U.audioExtFromMime(media.mimetype)}`);
  try {
    await U.downloadMediaTo(media, 'audio', inPath);
    return await ejecutarSaturacion(inPath, nivel);
  } finally {
    try { fs.unlinkSync(inPath); } catch (e) {}
  }
}

// Devuelve el OGG saturado de un audio ya guardado en memoria
async function saturarBuffer(buffer, extension, nivel) {
  const inPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_in${extension}`);
  try {
    fs.writeFileSync(inPath, buffer);
    return await ejecutarSaturacion(inPath, nivel);
  } finally {
    try { fs.unlinkSync(inPath); } catch (e) {}
  }
}

module.exports = {
  name: 'saturar',
  public: true,
  NIVEL_VALIDO,
  saturarMedia,
  saturarBuffer,
  run: async ({ sock, msg, groupJid, args, reply }) => {
    if (!NIVEL_VALIDO.test(args[0] || '')) return reply({ text: USO });
    const nivel = Number(args[0]);

    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'audio') return reply({ text: USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    try {
      const ogg = await saturarMedia(q.media, nivel);
      await sock.sendMessage(groupJid, {
        audio: ogg,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
      }, { quoted: msg });
    } catch (e) {
      console.error('[SATURAR]', e);
      return reply({ text: '❌ No se pudo saturar el audio. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
