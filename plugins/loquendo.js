const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const { EdgeTTS } = require('node-edge-tts');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { hayClave } = require('../lib/fishaudio');
const { registrar, vozFish, aOgg } = require('../lib/voz-fish');

const VOZ = 'bcdc2d4b044d4a6992d9260ce16715eb'; // "Loquendo", voz pública de fish.audio
const RESPALDO = 'es-ES-AlvaroNeural'; // voz de Microsoft, si Fish Audio no está
const MAX_CARACTERES = 500;

async function vozRespaldo(texto) {
  const mp3 = path.join(U.TMP_DIR, `${randomBytes(6).toString('hex')}.mp3`);
  try {
    await new EdgeTTS({ voice: RESPALDO, lang: 'es-ES' }).ttsPromise(texto, mp3);
    const audio = await fs.promises.readFile(mp3);
    return await aOgg([], stdin => { stdin.end(audio); });
  } finally {
    fs.rmSync(mp3, { force: true });
  }
}

module.exports = registrar({
  name: 'loquendo',
  nombre: 'Loquendo',
  origen: 'la voz robótica de los videos viejos de YouTube',
  voz: VOZ,
  public: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const texto = args.join(' ').trim();
    if (!/[\p{L}\p{N}]/u.test(texto)) return reply({ text: U.aPrefijo(`Uso: *!loquendo <texto>* (máx. ${MAX_CARACTERES} caracteres)`) });
    if (texto.length > MAX_CARACTERES) return reply({ text: `⚠️ El texto es muy largo (máx. ${MAX_CARACTERES} caracteres).` });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
    try {
      let audio = null;
      if (hayClave()) {
        // Sin emociones: Loquendo lo lee todo igual
        audio = await vozFish({ texto, emocion: 'normal' }, VOZ).catch(e => { console.error('[LOQUENDO] uso la voz de respaldo:', e.message); return null; });
      }
      audio ||= await vozRespaldo(texto);
      await sock.sendMessage(groupJid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[LOQUENDO]', e.message || e);
      await reply({ text: `❌ No pude generar el audio. (${e.message || e})` });
    }
  },
});
