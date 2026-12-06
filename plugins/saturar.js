const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const USO = 'Uso: responde a un audio con *!saturar <número>* (ej. !saturar 50)';

// Cada nivel sube 3 dB la ganancia y luego la recorta suavemente: a más nivel, más distorsión.
// Se limitan los dígitos para que la ganancia nunca se desborde a Infinity.
module.exports = {
  name: 'saturar',
  public: true,
  run: async ({ sock, msg, groupJid, args, reply }) => {
    if (!/^[1-9]\d{0,5}$/.test(args[0] || '')) return reply({ text: USO });
    const nivel = Number(args[0]);

    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'audio') return reply({ text: USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    const id = crypto.randomBytes(6).toString('hex');
    const inPath = path.join(U.TMP_DIR, `${id}_in${U.audioExtFromMime(q.media.mimetype)}`);
    const outPath = path.join(U.TMP_DIR, `${id}_out.ogg`);
    try {
      await U.downloadMediaTo(q.media, 'audio', inPath);
      await ff.runFFmpeg([
        '-i', inPath, '-vn',
        '-af', `volume=${nivel * 3}dB,asoftclip=type=tanh`,
        '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1',
        '-f', 'ogg', outPath,
      ], '-');
      await sock.sendMessage(groupJid, {
        audio: fs.readFileSync(outPath),
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
      }, { quoted: msg });
    } catch (e) {
      console.error('[SATURAR]', e);
      return reply({ text: '❌ No se pudo saturar el audio. ' + String(e.message || e).slice(0, 120) });
    } finally {
      for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
    }
  },
};
