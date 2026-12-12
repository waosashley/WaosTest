const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const subirArchivo = require('../lib/uploadimage');
const { consultar, buscarUrl } = require('../lib/stellarwa');

async function descargar(imagen) {
  const stream = await downloadContentFromMessage(imagen, 'image');
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

module.exports = {
  name: 'remini',
  aliases: ['enhance'],
  public: true,
  run: async ({ msg, reply }) => {
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const imagen = contexto?.quotedMessage?.imageMessage || msg.message?.imageMessage;
    if (!imagen) return reply({ text: 'Uso: responde a una imagen con *!remini* (o envía una imagen con *!remini* en el pie de foto).' });
    if (!/image\/(jpe?g|png)/.test(imagen.mimetype || '')) return reply({ text: '❌ Solo puedo mejorar imágenes JPG o PNG.' });

    if (!process.env.STELLARWA_KEY) return reply({ text: '❌ !remini no está configurado: falta la variable STELLARWA_KEY en el servidor.' });

    await reply({ text: '✨ Mejorando la imagen, esto puede tardar un poco...' });
    try {
      const entrada = await descargar(imagen);
      const url = await subirArchivo(entrada, 'image/jpeg', 'jpg');
      const resultado = await consultar('/tools/upscale', { url });
      console.log('[REMINI] respuesta', resultado.mimetype, resultado.buffer?.length, resultado.buffer?.subarray(0, 8).toString('hex'), resultado.json ? JSON.stringify(resultado.json).slice(0, 200) : '');
      const urlResultado = resultado.buffer ? null : buscarUrl(resultado.json);
      if (!resultado.buffer && !urlResultado) throw new Error('la API no devolvió una imagen');
      await reply({
        image: resultado.buffer || { url: urlResultado },
        mimetype: resultado.buffer ? resultado.mimetype : undefined,
        caption: '✨ ¡Imagen mejorada!',
      });
    } catch (e) {
      await reply({ text: `❌ No pude mejorar la imagen. (${e.message})` });
    }
  },
};
