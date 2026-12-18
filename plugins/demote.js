const U = require('../lib/utils');
const AG = require('../lib/adminGrupos');

// Solo admins. No se puede quitar admin a owners ni VIP.
module.exports = {
  name: 'demote',
  run: async ({ sock, msg, groupJid, isAdmin, getTarget, reply }) => {
    if (!isAdmin) return;
    const target = AG.usuarioMencionado(msg) || getTarget();
    if (!target) return reply({ text: 'Uso: !demote @usuario [@grupo]' });
    if (U.isBotOwner(target)) return reply({ text: '🔒 No se puede quitar admin a una owner o VIP del bot.' });
    const destinos = AG.gruposMencionados(msg);
    if (destinos.length) {
      const resultado = await AG.aplicarEnGrupos(sock, groupJid, destinos, target, 'demote');
      return reply(AG.resumen(resultado, 'demote', target));
    }
    await sock.groupParticipantsUpdate(groupJid, [target], 'demote');
    return reply({ text: `⬇️ @${U.userNum(target)} ya no es admin.`, mentions: [target] });
  },
};
