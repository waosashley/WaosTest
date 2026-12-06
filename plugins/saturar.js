const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const USO = 'Uso: responde a un audio con *!saturar <número>* (ej. !saturar 50)';

// Se limitan los dígitos para que la ganancia nunca se desborde a Infinity.
const NIVEL_VALIDO = /^[1-9]\d{0,5}$/;

// Cada nivel sube 3 dB la ganancia y luego la recorta suavemente: a más nivel, más distorsión.
// Devuelve el OGG saturado de un medio de audio descargable.
async function saturarMedia(media, nivel) {
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(U.TMP_DIR, `${id}_in${U.audioExtFromMime(media.mimetype)}`);
  const outPath = path.join(U.TMP_DIR, `${id}_out.ogg`);
  try {
    await U.downloadMediaTo(media, 'audio', inPath);
    await ff.runFFmpeg([
      '-i', inPath, '-vn',
      '-af', `volume=${nivel * 3}dB,asoftclip=type=tanh`,
      '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1',
      '-f', 'ogg', outPath,
    ], '-');
    return fs.readFileSync(outPath);
  } finally {
    for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

module.exports = {
  name: 'saturar',
  public: true,
  NIVEL_VALIDO,
  saturarMedia,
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
