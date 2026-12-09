const U = require('../lib/utils');

module.exports = {
  name: 'promote',
  run: async ({ sock, groupJid, isAdmin, getTarget, reply }) => {
    if (!isAdmin) return;
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !promote @usuario' });
    await sock.groupParticipantsUpdate(groupJid, [target], 'promote');
    return reply({ text: `👑 @${U.userNum(target)} ahora es admin.`, mentions: [target] });
  },
};
