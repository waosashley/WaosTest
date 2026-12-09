const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'dep',
  public: true,
  aliases: ['d'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const arg = (args[0] || '').toLowerCase();
    if (!arg) return reply({ text: 'Uso: !dep <cantidad> o !dep all' });
    const cantidad = arg === 'all' ? 'all' : Number(arg);
    E.perfil(groupJid, senderJid, msg.pushName);
    const movida = E.depositar(groupJid, senderJid, cantidad);
    if (movida === null) return reply({ text: '❌ Cantidad inválida o no tienes tantas monedas en la cartera.' });
    const p = E.perfil(groupJid, senderJid);
    return reply({ text: `🏦 Depositaste *${movida}* monedas. Cartera: ${p.saldo} · Banco: ${p.banco}` });
  },
};
