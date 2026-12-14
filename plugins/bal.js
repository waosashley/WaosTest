const E = require('../lib/economy');

module.exports = {
  name: 'bal',
  public: true,
  aliases: ['balance', 'wallet'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    return reply({ text: `💰 Cartera: *${p.wallet}* monedas\n🏦 Banco: *${p.bank}* monedas` });
  },
};
