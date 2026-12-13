const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';
const ROJOS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const COLORES = {
  black: 'negro', negro: 'negro', red: 'rojo', rojo: 'rojo',
};
const EMOJI = { negro: '⚫', rojo: '🔴', verde: '🟢' };

module.exports = {
  name: 'rt',
  public: true,
  aliases: ['ruleta', 'roulette'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const color = COLORES[(args[0] || '').toLowerCase()];
    if (!color || !args[1]) return reply({ text: 'Uso: *!rt black <monedas>* o *!rt red <monedas>*. Acierta el color y duplicas. El 0 verde gana la casa.' });
    E.perfil(groupJid, senderJid, msg.pushName);
    const saldo = E.perfil(groupJid, senderJid).saldo;
    const apuesta = E.cantidadCartera(args[1], saldo);
    if (apuesta === null) return reply({ text: `❌ Apuesta inválida. Tienes ${saldo} monedas en la cartera.` });

    const numero = E.aleatorio(0, 36);
    const caeEn = numero === 0 ? 'verde' : ROJOS.has(numero) ? 'rojo' : 'negro';
    const gana = caeEn === color;
    E.cobrar(groupJid, senderJid, gana ? apuesta : -apuesta);
    const nuevo = E.perfil(groupJid, senderJid).saldo;
    const cabecera = `🎡 La bola cayó en *${numero}* ${EMOJI[caeEn]} ${caeEn}.`;
    return reply({
      text: gana
        ? `${cabecera} Apostaste a ${EMOJI[color]} ${color} y ganaste *${apuesta}* monedas. Cartera: ${nuevo}.`
        : `${cabecera} Perdiste *${apuesta}* monedas. Cartera: ${nuevo}.`,
    });
  },
};
