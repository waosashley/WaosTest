const U = require('../lib/utils');

module.exports = {
  name: 'setimagen',
  aliases: ['setpp', 'setppgrupo'],
  run: async ({ sock, groupJid, msg, reply }) => {
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const imagen = contexto?.quotedMessage?.imageMessage || msg.message?.imageMessage;
    if (!imagen) return reply({ text: 'Uso: responde a una imagen con *!setimagen* (o envía una imagen con *!setimagen* en el pie de foto).' });
    try {
      const buffer = await U.downloadImageBuffer(imagen);
      await sock.updateProfilePicture(groupJid, buffer);
      await reply({ text: '✅ Foto del grupo actualizada.' });
    } catch (e) {
      await reply({ text: '❌ No pude cambiar la foto del grupo. ¿El bot es administrador?' });
    }
  },
};
