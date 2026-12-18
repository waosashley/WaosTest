const U = require('../lib/utils');
const { consultar, buscarUrl } = require('../lib/stellarwa');
const INTERACCIONES = require('../lib/interacciones');
const Nombres = require('../lib/nombres');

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

// Mención @número; si el JID es LID (sin número visible) se usa el nombre para no mostrar dígitos internos
async function etiquetaUsuario(sock, jid, nombreRespaldo) {
  if (!jid.endsWith('@lid')) return `@${U.userNum(jid)}`;
  return (await Nombres.obtener(sock, jid)) || nombreRespaldo || `@${U.userNum(jid)}`;
}

function crearInteraccion(i) {
  return async ({ sock, senderJid, args, getTarget, chatPartner, pushName, reply }) => {
    // Prioridad: número escrito (!kiss +52…) > mención/respuesta > interlocutor del chat privado
    const digitos = (args?.[0] || '').replace(/\D/g, '');
    let objetivo = null;
    if (digitos.length >= 7) {
      const jid = `${digitos}@s.whatsapp.net`;
      objetivo = (await Nombres.jidConNombre(sock, jid)) || jid;
    } else {
      objetivo = getTarget() || chatPartner || null;
    }
    const emisor = `@${U.userNum(senderJid)}`;
    const frase = objetivo
      ? `${emisor} está ${i.g} ${i.prep} ${await etiquetaUsuario(sock, objetivo, pushName)}`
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
