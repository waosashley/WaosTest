const E = require('../lib/economy');


module.exports = {
  name: 'bal',
  public: true,
  aliases: ['saldo', 'monedas'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    return reply({ text: `💰 Cartera: *${p.saldo}* monedas\n🏦 Banco: *${p.banco}* monedas` });
  },
};
