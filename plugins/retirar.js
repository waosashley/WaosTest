const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'retirar',
  public: true,
  aliases: ['ret'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const arg = (args[0] || '').toLowerCase();
    if (!arg) return reply({ text: 'Uso: !retirar <cantidad> o !retirar all' });
    const cantidad = arg === 'all' ? 'all' : Number(arg);
    E.perfil(groupJid, senderJid, msg.pushName);
    const movida = E.retirar(groupJid, senderJid, cantidad);
    if (movida === null) return reply({ text: '❌ Cantidad inválida o no tienes tantas monedas en el banco.' });
    const p = E.perfil(groupJid, senderJid);
    return reply({ text: `💸 Retiraste *${movida}* monedas. Cartera: ${p.saldo} · Banco: ${p.banco}` });
  },
};
