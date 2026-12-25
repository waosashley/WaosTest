const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { hayClave } = require('../lib/fishaudio');
const { vozFish, MAX_FISH } = require('../lib/voz-fish');
const { separarEmocion, interpretar } = require('../lib/teto-emocion');

const VOZ = 'c9d5a91f4e244064a410f339472f8fc7'; // "Sayori (DDLC) — Español LATAM – Original", voz pública de fish.audio

module.exports = {
  name: 'sayori',
  public: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const { emocion, texto } = separarEmocion(args.join(' '));
    if (!/[\p{L}\p{N}]/u.test(texto)) {
      return reply({ text: U.aPrefijo('Uso: *!sayori <texto>*\nLa IA elige la emoción, o la eliges tú: *!sayori (triste) <texto>*\nEmociones: feliz, triste, sorprendida, asustada, enojada, normal') });
    }
    if (texto.length > MAX_FISH) return reply({ text: `⚠️ El texto es muy largo (máx. ${MAX_FISH} caracteres).` });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
    if (!hayClave()) return reply({ text: '❌ Falta la variable FISH_API_KEY en el servidor.' });
    try {
      const lectura = emocion ? { emocion, texto } : await interpretar(texto);
      const audio = await vozFish(lectura, VOZ);
      await sock.sendMessage(groupJid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[SAYORI]', e.message);
      await reply({ text: `❌ No pude generar la voz de Sayori. (${e.message})` });
    }
  },
};
