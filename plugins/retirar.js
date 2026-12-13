const E = require('../lib/economy');


module.exports = {
  name: 'retirar',
  public: true,
  aliases: ['ret', 'with'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return;
    const arg = (args[0] || '').toLowerCase();
    if (!arg) return reply({ text: 'Uso: !retirar <cantidad> o !retirar all (también: todo, !with all)' });
    const cantidad = arg === 'all' || arg === 'todo' ? 'all' : Number(arg);
    E.perfil(groupJid, senderJid, msg.pushName);
    const movida = E.retirar(groupJid, senderJid, cantidad);
    if (movida === null) return reply({ text: '❌ Cantidad inválida o no tienes tantas monedas en el banco.' });
    const p = E.perfil(groupJid, senderJid);
    return reply({ text: `💸 Retiraste *${movida}* monedas. Cartera: ${p.saldo} · Banco: ${p.banco}` });
  },
};
