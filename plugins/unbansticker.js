const U = require('../lib/utils');
const { obtenerStickerMessage } = require('../lib/audiosticker');
const StickerHash = require('../lib/stickerhash');
module.exports = {
  name: 'unbansticker',
  run: async ({ msg, senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede desbanear stickers.' });
    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = obtenerStickerMessage(q);
    if (!sticker?.fileSha256) return reply({ text: 'Responde al sticker con !unbansticker' });
    const fileSha = U.hashToHex(sticker.fileSha256);
    delete U.bannedStickers[fileSha];
    try {
      const buf = await U.downloadStickerBuffer(sticker);
      const hash = U.sha256Hex(buf);
      delete U.bannedStickers[hash];
      StickerHash.quitar(hash);
    } catch (e) {}
    U.saveJSON('bannedStickers.json', U.bannedStickers);
  },
};
