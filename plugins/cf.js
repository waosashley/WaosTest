const E = require('../lib/economy');

module.exports = {
  name: 'cf',
  public: true,
  aliases: ['coinflip'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return;
    const lado = (args[0] || '').toLowerCase();
    const LADOS = { cara: 'cara', cruz: 'cruz' };
    if (!LADOS[lado] || !args[1]) return reply({ text: 'Uso: *!cf <cara|cruz> <cantidad>* (ej: !cf cara 100). Acierta y duplicas lo apostado.' });
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const apuesta = E.cantidad(args[1], p.wallet);
    if (apuesta === null) return reply({ text: `❌ Apuesta inválida. Tienes ${p.wallet} monedas en la cartera.` });

    const cae = Math.random() < 0.5 ? 'cara' : 'cruz';
    const gana = cae === LADOS[lado];
    E.guardarPerfil(groupJid, senderJid, { wallet: p.wallet + (gana ? apuesta : -apuesta) });
    const nuevo = E.perfil(groupJid, senderJid).wallet;
    return reply({
      text: gana
        ? `🪙 Cayó *${cae}*. Ganaste *${apuesta}* monedas. Cartera: ${nuevo}.`
        : `🪙 Cayó *${cae}*. Perdiste *${apuesta}* monedas. Cartera: ${nuevo}.`,
    });
  },
};
