const U = require('../lib/utils');
const AG = require('../lib/adminGrupos');

module.exports = {
  name: 'promote',
  run: async ({ sock, msg, groupJid, isAdmin, getTarget, reply }) => {
    if (!isAdmin) return;
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !promote @usuario [@grupo]' });
    const destinos = AG.gruposMencionados(msg);
    if (destinos.length) {
      const resultado = await AG.aplicarEnGrupos(sock, groupJid, destinos, target, 'promote');
      return reply(AG.resumen(resultado, 'promote', target));
    }
    await sock.groupParticipantsUpdate(groupJid, [target], 'promote');
    return reply({ text: `👑 @${U.userNum(target)} ahora es admin.`, mentions: [target] });
  },
};
