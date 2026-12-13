const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'cf',
  public: true,
  aliases: ['cara', 'coinflip'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    if (!args[0]) return reply({ text: 'Uso: *!cf <monedas>* o *!cf all*. Cara duplicas la apuesta, cruz lo pierdes.' });
    E.perfil(groupJid, senderJid, msg.pushName);
    const saldo = E.perfil(groupJid, senderJid).saldo;
    const apuesta = E.cantidadCartera(args[0], saldo);
    if (apuesta === null) return reply({ text: `❌ Apuesta inválida. Tienes ${saldo} monedas en la cartera.` });

    const gana = Math.random() < 0.5;
    E.cobrar(groupJid, senderJid, gana ? apuesta : -apuesta);
    const nuevo = E.perfil(groupJid, senderJid).saldo;
    const cae = gana ? 'cara' : 'cruz';
    return reply({
      text: gana
        ? `🪙 Cayó *${cae}*. Duplicaste tu apuesta y ganaste *${apuesta}* monedas. Cartera: ${nuevo}.`
        : `🪙 Cayó *${cae}*. Perdiste *${apuesta}* monedas. Cartera: ${nuevo}.`,
    });
  },
};
