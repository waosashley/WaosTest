const U = require('../lib/utils');
const BotBans = require('../lib/botbans');

module.exports = {
  name: 'banchat',
  public: true,
  run: async ({ groupJid, senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    if (!groupJid.endsWith('@g.us')) return reply({ text: 'Usa !banchat dentro del grupo que quieres bloquear.' });
    BotBans.banearChat(groupJid);
    await reply({ text: '🚫 El bot dejará de responder comandos en este grupo (los owners sí pueden usarlo).' });
  },
};
