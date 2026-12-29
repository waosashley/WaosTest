const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');

// TEMPORAL: quita todos los baneos de audio (huellas y sonidos) de todos los grupos. Solo owners.
module.exports = {
  name: 'desbanaraudios',
  public: true,
  run: async ({ senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners.' });
    const audioShas = new Set(Object.values(U.loadJSON('stickerAudio.json', {})).map(m => m?.audioSha).filter(Boolean));
    const quitados = StickerBans.desbanearAudios(audioShas);
    return reply({ text: `🔊 Baneos de audio quitados: ${quitados}.` });
  },
};
