const Warns = require('../lib/warns');
module.exports = {
  name: 'warn',
  aliases: ['advertir'],
  run: async ({ sock, groupJid, senderJid, getTarget }) => {
    const target = getTarget();
    if (!target || target === senderJid) return;
    await Warns.advertir(sock, groupJid, target);
  },
};
