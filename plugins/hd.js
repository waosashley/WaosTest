const sharp = require('sharp');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const USO = 'Uso: responde a una imagen con *!hd* (o envía una imagen con *!hd* en el pie de foto).';
const MAX_LADO = 2400;

async function descargar(imageMessage) {
  const stream = await downloadContentFromMessage(imageMessage, 'image');
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

module.exports = {
  name: 'hd',
  aliases: ['mejorar'],
  public: true,
  run: async ({ msg, reply }) => {
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const imagen = contexto?.quotedMessage?.imageMessage || msg.message?.imageMessage;
    if (!imagen) return reply({ text: USO });

    try {
      const entrada = await descargar(imagen);
      const { width = 0, height = 0 } = await sharp(entrada).metadata();
      const lado = Math.max(width, height);
      if (!lado) return reply({ text: '❌ No pude leer la imagen.' });

      const factor = Math.min(2, MAX_LADO / lado);
      if (factor <= 1) return reply({ text: '⚠️ La imagen ya es muy grande para mejorarla.' });

      const salida = await sharp(entrada)
        .resize({ width: Math.round(width * factor), height: Math.round(height * factor), kernel: 'lanczos3' })
        .sharpen({ sigma: 1 })
        .jpeg({ quality: 92 })
        .toBuffer();

      await reply({ image: salida, caption: `✨ Imagen mejorada (${factor.toFixed(1)}x)` });
    } catch (e) {
      await reply({ text: `❌ No pude mejorar la imagen. (${e.message})` });
    }
  },
};
