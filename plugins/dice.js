const E = require('../lib/economy');

module.exports = {
  name: 'dice',
  public: true,
  aliases: ['dado'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: `🎲 Sacaste *${E.aleatorio(1, 6)}*.` });
    if (!args[0]) return reply({ text: 'Uso: *!dice <cantidad>*. Tiras un dado contra el bot: si sacas más, ganas lo apostado; si empatan, recuperas tu apuesta.' });
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const apuesta = E.cantidad(args[0], p.wallet);
    if (apuesta === null) return reply({ text: `❌ Apuesta inválida. Tienes ${p.wallet} monedas en la cartera.` });

    const tuyo = E.aleatorio(1, 6);
    const bot = E.aleatorio(1, 6);
    const cambio = tuyo > bot ? apuesta : tuyo < bot ? -apuesta : 0;
    E.guardarPerfil(groupJid, senderJid, { wallet: p.wallet + cambio });
    const nuevo = E.perfil(groupJid, senderJid).wallet;
    const cabecera = `🎲 Tú: *${tuyo}* · Bot: *${bot}*.`;
    if (cambio > 0) return reply({ text: `${cabecera} Ganaste *${apuesta}* monedas. Cartera: ${nuevo}.` });
    if (cambio < 0) return reply({ text: `${cabecera} Perdiste *${apuesta}* monedas. Cartera: ${nuevo}.` });
    return reply({ text: `${cabecera} Empate: recuperas tu apuesta. Cartera: ${nuevo}.` });
  },
};
