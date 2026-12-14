const E = require('../lib/economy');

// Pago = multiplicador de la apuesta si salen tres iguales. Dos iguales devuelven la apuesta.
const SIMBOLOS = [
  { e: '🍒', m: 3 }, { e: '🍋', m: 5 }, { e: '🍉', m: 8 },
  { e: '⭐', m: 12 }, { e: '💎', m: 25 }, { e: '7️⃣', m: 50 },
];

module.exports = {
  name: 'slots',
  public: true,
  aliases: ['tragamonedas'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return;
    if (!args[0]) return reply({ text: 'Uso: *!slots <cantidad>*. Tres iguales pagan su multiplicador, dos iguales devuelven la apuesta.' });
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const apuesta = E.cantidad(args[0], p.wallet);
    if (apuesta === null) return reply({ text: `❌ Apuesta inválida. Tienes ${p.wallet} monedas en la cartera.` });

    const giros = [0, 1, 2].map(() => SIMBOLOS[E.aleatorio(0, SIMBOLOS.length - 1)]);
    const [a, b, c] = giros;
    const tiras = giros.map(s => s.e).join(' ');
    let pago = 0;
    if (a.e === b.e && b.e === c.e) pago = apuesta * a.m;
    else if (a.e === b.e || b.e === c.e || a.e === c.e) pago = apuesta;

    E.guardarPerfil(groupJid, senderJid, { wallet: p.wallet - apuesta + pago });
    const nuevo = E.perfil(groupJid, senderJid).wallet;
    const resultado = pago > apuesta
      ? `🎉 Ganaste *${pago - apuesta}* monedas.`
      : pago === apuesta ? '😐 Recuperas tu apuesta.' : `💀 Perdiste *${apuesta}* monedas.`;
    return reply({ text: `🎰 [ ${tiras} ]\n${resultado} Cartera: ${nuevo}.` });
  },
};
