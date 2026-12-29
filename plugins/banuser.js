const U = require('../lib/utils');
const BotBans = require('../lib/botbans');

module.exports = {
  name: 'banuser',
  public: true,
  run: async ({ sock, senderJid, senderPn, getTarget, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !banuser @usuario' });
    const jids = await U.jidsDeUsuario(sock, target);
    BotBans.banearUsuario(jids.map(U.userNum));
    await reply({ text: `🚫 @${U.userNum(target)} no podrá usar el bot.`, mentions: [target] });
  },
};
