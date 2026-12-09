const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'bal',
  public: true,
  aliases: ['saldo', 'monedas'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    return reply({ text: `💰 Cartera: *${p.saldo}* monedas\n🏦 Banco: *${p.banco}* monedas` });
  },
};
