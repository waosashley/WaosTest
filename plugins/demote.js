const U = require('../lib/utils');

// Solo admins. No se puede quitar admin a owners ni VIP.
module.exports = {
  name: 'demote',
  run: async ({ sock, groupJid, isAdmin, getTarget, reply }) => {
    if (!isAdmin) return;
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !demote @usuario' });
    if (U.isBotOwner(target)) return reply({ text: '🔒 No se puede quitar admin a una owner o VIP del bot.' });
    await sock.groupParticipantsUpdate(groupJid, [target], 'demote');
    return reply({ text: `⬇️ @${U.userNum(target)} ya no es admin.`, mentions: [target] });
  },
};
