const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');
const { leerAudioSticker, enviarStickerConAudio, esWebpAnimado } = require('../lib/audiosticker');
const path = require('path');
const fs = require('fs');
module.exports = {
  name: 'bannedstickers',
  aliases: ['stickersbans', 'stickerbans'],
  // Sin argumento o "group": baneos de este grupo. "community"/"com" (solo owners): baneos globales.
  run: async ({ senderJid, senderPn, groupJid, sock, args, reply }) => {
    const comunidad = (args || []).some(a => ['community', 'com'].includes(a.toLowerCase()));
    if (comunidad && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden ver los baneos de comunidad.' });
    const hashes = comunidad ? StickerBans.listarGlobales() : StickerBans.listarEn(groupJid);
    const ambito = comunidad ? 'en la comunidad' : 'en este grupo';
    if (!hashes.length) return reply({ text: `No hay stickers baneados ${ambito}.` });
    await sock.sendMessage(senderJid, { text: `Stickers baneados ${ambito}: ${hashes.length}` });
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
