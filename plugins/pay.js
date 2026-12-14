const E = require('../lib/economy');

module.exports = {
  name: 'pay',
  public: true,
  aliases: ['transfer'],
  run: async ({ groupJid, senderJid, msg, args, getTarget, reply }) => {
    if (!E.activa(groupJid)) return;
    const uso = 'Uso: *!pay @usuario <cantidad>* o *!pay <cantidad> @usuario* (también *all*)';
    const destino = getTarget();
    const cantidadArg = args.find(a => /^(all|todo|\d+)$/i.test(a));
    if (!destino || !cantidadArg) return reply({ text: uso });
    if (destino === senderJid) return reply({ text: '🤨 No puedes pagarte a ti mismo.' });

    E.perfil(groupJid, senderJid, msg.pushName);
    const n = E.transferir(groupJid, senderJid, destino, cantidadArg);
    if (n === null) return reply({ text: '❌ Cantidad inválida o no tienes tantas monedas en la cartera.' });
    const p = E.perfil(groupJid, senderJid);
    return reply({
      text: `💸 Pagaste *${n}* monedas a @${destino.split('@')[0]}. Tu cartera: ${p.wallet}.`,
      mentions: [destino],
    });
  },
};
