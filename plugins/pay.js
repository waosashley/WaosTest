const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'pay',
  public: true,
  aliases: ['pagar', 'transferir'],
  run: async ({ groupJid, senderJid, msg, args, getTarget, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const uso = 'Uso: *!pay @usuario <monedas>* o *!pay <monedas> @usuario* (también *all*)';
    const destino = getTarget();
    const cantidadArg = args.find(a => /^(all|\d+)$/i.test(a));
    if (!destino || !cantidadArg) return reply({ text: uso });
    if (destino === senderJid) return reply({ text: '🤨 No puedes pagarte a ti mismo.' });

    E.perfil(groupJid, senderJid, msg.pushName);
    const n = E.transferir(groupJid, senderJid, destino, cantidadArg);
    if (n === null) return reply({ text: '❌ Cantidad inválida o no tienes tantas monedas en la cartera.' });
    const saldo = E.perfil(groupJid, senderJid).saldo;
    return reply({
      text: `💸 Pagaste *${n}* monedas a @${destino.split('@')[0]}. Tu cartera: ${saldo}.`,
      mentions: [destino],
    });
  },
};
