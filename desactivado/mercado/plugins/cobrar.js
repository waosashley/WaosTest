const E = require('../lib/economy');
const M = require('../lib/mercado');

module.exports = {
  name: 'cobrar',
  public: true,
  aliases: ['cobro'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    E.perfil(groupJid, senderJid, msg.pushName);
    const r = M.cobrarDividendos(groupJid, senderJid);
    if (r.error) return reply({ text: `ℹ️ ${r.error}` });
    const saldo = E.perfil(groupJid, senderJid).saldo;
    return reply({ text: `💵 Cobraste *${r.total}* monedas de dividendos. Cartera de este grupo: ${saldo}.` });
  },
};
