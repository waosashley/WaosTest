const E = require('../lib/economy');

module.exports = {
  name: 'with',
  public: true,
  aliases: ['withdraw'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return;
    if (!args[0]) return reply({ text: 'Uso: *!with <cantidad>* o *!with all*. Saca dinero del banco a la cartera.' });
    E.perfil(groupJid, senderJid, msg.pushName);
    const n = E.retirar(groupJid, senderJid, args[0]);
    if (n === null) return reply({ text: '❌ Cantidad inválida o no tienes tantas monedas en el banco.' });
    const p = E.perfil(groupJid, senderJid);
    return reply({ text: `💵 Sacaste *${n}* monedas. Cartera: ${p.wallet} · Banco: ${p.bank}.` });
  },
};
