const U = require('../lib/utils');
const { leerAudioSticker, enviarStickerConAudio, esWebpAnimado } = require('../lib/audiosticker');
const path = require('path');
const fs = require('fs');
module.exports = {
  name: 'bannedstickers',
  aliases: ['stickersbans', 'stickerbans'],
  run: async ({ senderJid, groupJid, sock, reply }) => {
    const hashes = Object.keys(U.bannedStickers);
    if (!hashes.length) return reply({ text: 'No hay stickers baneados.' });
    await sock.sendMessage(senderJid, { text: `Stickers baneados: ${hashes.length}` });
    for (const h of hashes) {
      const fp = path.join(U.STICKERS_DIR, `${h}.webp`);
      if (!fs.existsSync(fp)) continue;
      try {
        const webp = fs.readFileSync(fp);
        const audio = leerAudioSticker(h);
        if (audio) await enviarStickerConAudio(sock, senderJid, undefined, webp, audio.ogg, audio.seconds, esWebpAnimado(webp));
        else await sock.sendMessage(senderJid, { sticker: webp });
      } catch (e) {}
    }
    await reply({ text: '📩 Te envié los stickers baneados por privado.' });
  },
};
