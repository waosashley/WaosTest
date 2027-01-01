const sharp = require('sharp');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const VO = require('../lib/viewonce-sticker');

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
  run: async ({ msg, groupJid, senderJid, reply }) => {
    const chat = groupJid || senderJid || msg.key?.remoteJid;
    // Un citado de una sola vista se resuelve por la caché: el nodo citado suele venir sin URL válida
    const esVO = VO.esCitadaViewOnce(msg);
    const vo = esVO ? await VO.citado(msg, chat, { incluirAudio: false }) : null;
    if (esVO && !vo) return reply({ text: USO }); // interruptor apagado ⇒ ignoramos el view-once
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const imagen = contexto?.quotedMessage?.imageMessage || msg.message?.imageMessage;
    if (!imagen && !vo) return reply({ text: USO });

    try {
      const entrada = vo?.buffer ?? await descargar(imagen);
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
