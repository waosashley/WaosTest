const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { EdgeTTS } = require('node-edge-tts');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const VOZ = 'es-ES-AlvaroNeural';
const MAX_CARACTERES = 500;

const borrar = (...rutas) => rutas.forEach(r => fs.promises.unlink(r).catch(() => {}));

module.exports = {
  name: 'loquendo',
  public: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!loquendo <texto>* (máx. 500 caracteres)' });
    if (texto.length > MAX_CARACTERES) return reply({ text: `⚠️ El texto es muy largo (máx. ${MAX_CARACTERES} caracteres).` });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    const id = crypto.randomBytes(6).toString('hex');
    const mp3 = path.join(U.TMP_DIR, `${id}.mp3`);
    const ogg = path.join(U.TMP_DIR, `${id}.ogg`);
    try {
      await new EdgeTTS({ voice: VOZ, lang: 'es-ES' }).ttsPromise(texto, mp3);
      await new Promise((resolve, reject) => execFile(ff.FFMPEG,
        ['-y', '-i', mp3, '-vn', '-c:a', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000', '-f', 'ogg', ogg],
        err => (err ? reject(err) : resolve())));
      await sock.sendMessage(groupJid, {
        audio: await fs.promises.readFile(ogg),
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
      }, { quoted: msg });
    } catch (e) {
      await reply({ text: `❌ No pude generar el audio. (${e.message})` });
    } finally {
      borrar(mp3, ogg);
    }
  },
};
