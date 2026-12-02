const U = require('../lib/utils');
const { obtenerStickerMessage } = require('../lib/audiosticker');
module.exports = {
  name: 'unbansticker',
  run: async ({ msg, reply }) => {
    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = obtenerStickerMessage(q);
    if (!sticker?.fileSha256) return reply({ text: 'Responde al sticker con !unbansticker' });
    const fileSha = U.hashToHex(sticker.fileSha256);
    delete U.bannedStickers[fileSha];
    try {
      const buf = await U.downloadStickerBuffer(sticker);
      delete U.bannedStickers[U.sha256Hex(buf)];
    } catch (e) {}
    U.saveJSON('bannedStickers.json', U.bannedStickers);
  },
};
