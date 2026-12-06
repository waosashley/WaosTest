const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const AudioSticker = require('../lib/audiosticker');
const { saturarMedia, saturarBuffer, NIVEL_VALIDO } = require('./saturar');

const USO = 'Uso: responde a un sticker con audio con *!saturarsticker <número>* (ej. !saturarsticker 50)';

module.exports = {
  name: 'saturarsticker',
  public: true,
  run: async ({ sock, msg, groupJid, args, reply }) => {
    if (!NIVEL_VALIDO.test(args[0] || '')) return reply({ text: USO });
    const nivel = Number(args[0]);

    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    try {
      let ogg;
      const audio = AudioSticker.obtenerAudioSticker(quoted);
      if (audio) {
        ogg = await saturarMedia(audio, nivel);
      } else {
        // Audio guardado al banear el sticker (data/stickers/<hash>.ogg)
        const sticker = AudioSticker.obtenerStickerMessage(quoted);
        const guardado = sticker?.fileSha256 ? AudioSticker.leerAudioSticker(U.sha256Hex(await U.downloadStickerBuffer(sticker))) : null;
        if (!guardado) {
          const stickerCitado = quoted?.audioStickerMessage?.message?.stickerMessage || quoted?.stickerMessage;
          console.log('[SATURARSTICKER] sin audio. Claves citadas:', Object.keys(quoted || {}), '| claves del sticker:', Object.keys(stickerCitado || {}));
          return reply({ text: USO });
        }
        ogg = await saturarBuffer(guardado.ogg, '.ogg', nivel);
      }
      await sock.sendMessage(groupJid, {
        audio: ogg,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
      }, { quoted: msg });
    } catch (e) {
      console.error('[SATURARSTICKER]', e);
      return reply({ text: '❌ No se pudo saturar el audio del sticker. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
