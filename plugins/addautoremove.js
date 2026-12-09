const AR = require('../lib/autoremove');
const U = require('../lib/utils');

// Solo admins (el comando no es público). Responde a un sticker para activar o quitar el autoborrado en este grupo.
module.exports = {
  name: 'addautoremove',
  run: async ({ msg, groupJid, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const q = ctx?.quotedMessage;
    if (!q?.stickerMessage?.fileSha256) return reply({ text: 'Uso: responde a un sticker con *!addautoremove*. Si ya está activo, lo desactiva.' });
    const sticker = q.stickerMessage;
    const buffer = await U.downloadStickerBuffer(sticker).catch(() => null);
    const resultado = AR.alternar(groupJid, sticker, buffer);
    return reply({ text: resultado === 'added'
      ? '🗑️ Autoborrado activado para ese sticker en este grupo.'
      : '✅ Autoborrado desactivado para ese sticker en este grupo.' });
  },
};
