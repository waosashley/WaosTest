const U = require('../lib/utils');

module.exports = {
  name: 'listowners',
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    }
    const owners = U.listBotOwners();
    const lineas = owners.map((n, i) => `▸ ${n}${i === 0 ? ' (principal)' : ''}`);
    return reply({ text: `👑 *Owners del bot:*\n${lineas.join('\n')}` });
  },
};
