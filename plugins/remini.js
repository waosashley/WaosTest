const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const subirArchivo = require('../lib/uploadimage');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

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

    const clave = process.env.STELLARWA_KEY;
    if (!clave) return reply({ text: '❌ !remini no está configurado: falta la variable STELLARWA_KEY en el servidor.' });

    await reply({ text: '✨ Mejorando la imagen, esto puede tardar un poco...' });
    try {
      const entrada = await descargar(imagen);
      const url = await subirArchivo(entrada, 'image/jpeg', 'jpg');
      const res = await fetch(`https://api.stellarwa.xyz/tools/upscale?url=${encodeURIComponent(url)}&key=${encodeURIComponent(clave)}`, {
        headers: { accept: 'image/*', 'User-Agent': UA },
        signal: AbortSignal.timeout(90000),
      });
      const salida = Buffer.from(await res.arrayBuffer());
      if (!res.ok || salida.length === 0) throw new Error(`API HTTP ${res.status}`);
      await reply({ image: salida, caption: '✨ ¡Imagen mejorada!' });
    } catch (e) {
      await reply({ text: `❌ No pude mejorar la imagen. (${e.message})` });
    }
  },
};
