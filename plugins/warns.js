const U = require('../lib/utils');
const Warns = require('../lib/warns');

module.exports = {
  name: 'warns',
  aliases: ['advertencias'],
  public: true,
  run: async ({ groupJid, senderJid, getTarget, reply }) => {
    const target = getTarget() || senderJid;
    const total = Warns.obtener(groupJid, target);
    await reply({
      text: `⚠️ @${U.userNum(target)} tiene ${total}/${Warns.LIMITE} advertencias.`,
      mentions: [target],
    });
  },
};
