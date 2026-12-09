const U = require('../lib/utils');
const Mutes = require('../lib/mutes');

// Solo la dueña principal (y VIP, como en !addowner). Duración con las mismas marcas que !mute: 60s, 1h, 1d...
module.exports = {
  name: 'addownertemp',
  run: async ({ sock, senderJid, senderPn, args, getTarget, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    const target = getTarget();
    const durToken = args.find(a => /^\d+[smhd]$/i.test(a));
    const ms = durToken ? Mutes.parseDuracion(durToken) : null;
    if (!target || !ms) return reply({ text: 'Uso: !addownertemp @usuario <tiempo> (ej. 60s, 1h, 1d)' });
    if (U.esPrincipalReal(target)) return reply({ text: 'ℹ️ Esa persona ya es la dueña principal.' });
    U.addTempOwner(await U.jidsDeUsuario(sock, target), ms);
    return reply({ text: `⏳ @${U.userNum(target)} es owner temporal por ${Mutes.formatoRestante(ms)}.`, mentions: [target] });
  },
};
