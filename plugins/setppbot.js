const sharp = require('sharp');
const U = require('../lib/utils');

module.exports = {
  name: 'setppbot',
  public: true,
  run: async ({ sock, msg, senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const imagen = contexto?.quotedMessage?.imageMessage || msg.message?.imageMessage;
    if (!imagen) return reply({ text: 'Uso: responde a una imagen con *!setppbot*.' });
    try {
      const entrada = await U.downloadImageBuffer(imagen);
      const { width = 0, height = 0 } = await sharp(entrada).metadata();
      const salida = await sharp(entrada)
        .resize(width > height ? { width: 720 } : { height: 720 })
        .jpeg({ quality: 92 })
        .toBuffer();
      await sock.updateProfilePicture(sock.user.id, salida);
      await reply({ text: '✅ Foto del bot actualizada.' });
    } catch (e) {
      await reply({ text: `❌ No pude cambiar la foto del bot. (${e.message})` });
    }
  },
};
