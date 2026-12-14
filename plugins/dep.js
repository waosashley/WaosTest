const E = require('../lib/economy');

module.exports = {
  name: 'dep',
  public: true,
  aliases: ['deposit'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return;
    if (!args[0]) return reply({ text: 'Uso: *!dep <cantidad>* o *!dep all*. Mueve dinero de la cartera al banco.' });
    E.perfil(groupJid, senderJid, msg.pushName);
    const n = E.depositar(groupJid, senderJid, args[0]);
    if (n === null) return reply({ text: '❌ Cantidad inválida o no tienes tantas monedas en la cartera.' });
    const p = E.perfil(groupJid, senderJid);
    return reply({ text: `🏦 Depositaste *${n}* monedas. Cartera: ${p.wallet} · Banco: ${p.bank}.` });
  },
};
