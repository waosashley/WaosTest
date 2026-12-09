const E = require('../lib/economy');

module.exports = {
  name: 'economy',
  aliases: ['economia'],
  run: async ({ groupJid, isAdmin, args, reply }) => {
    if (!isAdmin) return;
    const sub = (args[0] || '').toLowerCase();
    if (sub !== 'on' && sub !== 'off') {
      return reply({ text: `💰 Economía: *${E.activa(groupJid) ? 'ON' : 'OFF'}*\nUso: !economy on / !economy off` });
    }
    E.setActiva(groupJid, sub === 'on');
    return reply({ text: sub === 'on' ? '💰 Economía activada en este grupo.' : '💰 Economía desactivada en este grupo.' });
  },
};
