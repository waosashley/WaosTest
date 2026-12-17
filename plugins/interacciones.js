const U = require('../lib/utils');
const { consultar, buscarUrl } = require('../lib/stellarwa');
const INTERACCIONES = require('../lib/interacciones');

// Envía lo que devuelva la API como GIF/video, imagen o archivo, con el texto como pie
async function enviarMedia(reply, resultado, caption, mentions) {
  if (resultado.buffer) {
    const mime = resultado.mimetype;
    if (mime === 'image/gif') return reply({ video: resultado.buffer, gifPlayback: true, caption, mentions });
    if (mime.startsWith('video/')) return reply({ video: resultado.buffer, gifPlayback: true, caption, mentions });
    if (mime.startsWith('image/')) return reply({ image: resultado.buffer, caption, mentions });
    throw new Error(`formato no soportado (${mime})`);
  }

  const url = buscarUrl(resultado.json);
  if (!url) throw new Error('la API no devolvió un archivo');
  if (/\.gif(\?|$)/i.test(url)) return reply({ video: { url }, gifPlayback: true, caption, mentions });
  if (/\.(mp4|webm|mkv)(\?|$)/i.test(url)) return reply({ video: { url }, gifPlayback: true, caption, mentions });
  return reply({ image: { url }, caption, mentions });
}

function crearInteraccion(i) {
  return async ({ senderJid, getTarget, reply }) => {
    const objetivo = getTarget();
    const emisor = `@${U.userNum(senderJid)}`;
    const frase = objetivo
      ? `${emisor} está ${i.g} ${i.prep} @${U.userNum(objetivo)}`
      : `${emisor} está ${i.g}`;
    const mentions = objetivo ? [senderJid, objetivo] : [senderJid];

    try {
      const resultado = await consultar('/sfw/interaction', { inter: i.key });
      await enviarMedia(reply, resultado, frase, mentions);
    } catch (e) {
      console.error(`[INTERACCION ${i.key}]`, e.message);
      await reply({ text: `❌ !${i.alias} falló: ${e.message}` });
    }
  };
}

module.exports = INTERACCIONES.map(i => ({
  name: i.key,
  aliases: [i.alias].filter(a => a !== i.key),
  public: true,
  run: crearInteraccion(i),
}));
