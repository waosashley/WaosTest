const U = require('../lib/utils');
const Mutes = require('../lib/mutes');
module.exports = {
  name: 'mutec',
  aliases: ['silenciarc'],
  run: async ({ sock, groupJid, senderJid, senderPn, getTarget, args, reply }) => {
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !mutec @usuario [duración] (ej. !mutec @usuario 1d)' });
    if (target === senderJid) return;
    if (!U.esPrincipalReal(senderJid, senderPn) && await U.isSenderAdmin(sock, groupJid, target))
      return reply({ text: 'No puedo mutear a un administrador.' });
    const durToken = args.find(a => /^\d+[smhd]$/i.test(a));
    const ms = durToken ? Mutes.parseDuracion(durToken) : null;
    Mutes.mutear(Mutes.GLOBAL, target, ms);
    const duracion = ms == null ? '' : ` por ${Mutes.formatoRestante(ms)}`;
    return reply({ text: `🔇 @${target.split('@')[0]} silenciado en toda la comunidad${duracion}.`, mentions: [target] });
  },
};
