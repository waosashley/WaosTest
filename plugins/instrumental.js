const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const subirArchivo = require('../lib/uploadimage');
const { consultar } = require('../lib/stellarwa');

async function descargar(mensaje, tipo) {
  const stream = await downloadContentFromMessage(mensaje, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

// Todas las URLs http(s) de la respuesta, aunque estén anidadas
function todasLasUrls(valor, acumulado = []) {
  if (typeof valor === 'string') {
    if (/^https?:\/\//.test(valor)) acumulado.push(valor);
  } else if (valor && typeof valor === 'object') {
    for (const hijo of Object.values(valor)) todasLasUrls(hijo, acumulado);
  }
  return acumulado;
}

module.exports = {
  name: 'instrumental',
  aliases: ['instrument'],
  public: true,
  run: async ({ msg, reply }) => {
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const audio = (contexto?.quotedMessage || msg.message || {}).audioMessage;
    if (!audio) return reply({ text: 'Uso: responde a un audio con *!instrumental*.' });

    await reply({ text: '🎼 Separando la voz del instrumental...' });
    try {
      const mime = (audio.mimetype || 'audio/mpeg').split(';')[0];
      const enlace = await subirArchivo(await descargar(audio, 'audio'), mime, mime.split('/')[1] || 'mp3');
      const resultado = await consultar('/tools/vocalremover', { url: enlace });

      if (resultado.buffer) return reply({ audio: resultado.buffer, mimetype: 'audio/mpeg' });
      const urls = todasLasUrls(resultado.json);
      if (urls.length === 0) throw new Error(`sin archivo en la respuesta: ${JSON.stringify(resultado.json).slice(0, 300)}`);
      for (const url of urls) await reply({ audio: { url }, mimetype: 'audio/mpeg' });
    } catch (e) {
      console.error('[INSTRUMENTAL]', e.message);
      await reply({ text: `❌ !instrumental falló: ${e.message}` });
    }
  },
};
