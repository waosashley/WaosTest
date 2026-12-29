const U = require('../lib/utils');
const BotBans = require('../lib/botbans');

module.exports = {
  name: 'unbanchat',
  public: true,
  run: async ({ groupJid, senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    BotBans.desbanearChat(groupJid);
    await reply({ text: '✅ El bot vuelve a responder comandos en este grupo.' });
  },
};
