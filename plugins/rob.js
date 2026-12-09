const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'rob',
  public: true,
  aliases: ['robar'],
  run: async ({ groupJid, senderJid, senderPn, msg, getTarget, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const victima = getTarget();
    if (!victima) return reply({ text: 'Uso: !rob @usuario (se roba de su cartera, no del banco)' });
    if (victima === senderJid) return reply({ text: '🤨 No puedes robarte a ti mismo.' });

    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoRobo, E.ROBO_MS);
    if (espera > 0) return reply({ text: `🚓 La policía te vigila. Puedes robar otra vez en ${E.formatoTiempo(espera)}.` });

    const r = E.robar(groupJid, senderJid, victima);
    if (r.motivo === 'sinDinero') return reply({ text: `🫙 @${victima.split('@')[0]} no tiene monedas en la cartera.`, mentions: [victima] });
    if (r.ok) return reply({ text: `🥷 Robaste *${r.botin}* monedas a @${victima.split('@')[0]}.`, mentions: [victima] });
    return reply({ text: `🚨 Te pillaron. Pagas una multa de *${r.multa}* monedas.` });
  },
};
