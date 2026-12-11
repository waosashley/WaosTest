const U = require('../lib/utils');
const Mutes = require('../lib/mutes');
module.exports = {
  name: 'mutec',
  aliases: ['silenciarc'],
  run: async ({ sock, groupJid, senderJid, senderPn, getTarget, args, reply }) => {
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !mutec @usuario [duración] (desde un grupo de la comunidad)' });
    if (target === senderJid) return;
    const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
    if (!comunidad) return reply({ text: '❌ Este grupo no pertenece a una comunidad.' });
    if (!U.esPrincipalReal(senderJid, senderPn) && await U.isSenderAdmin(sock, groupJid, target))
      return reply({ text: 'No puedo mutear a un administrador.' });
    const durToken = args.find(a => /^\d+[smhd]$/i.test(a));
    const ms = durToken ? Mutes.parseDuracion(durToken) : null;
    Mutes.mutear(comunidad, target, ms);
    const duracion = ms == null ? '' : ` por ${Mutes.formatoRestante(ms)}`;
    return reply({ text: `🔇 @${target.split('@')[0]} silenciado en toda la comunidad${duracion}.`, mentions: [target] });
  },
};
