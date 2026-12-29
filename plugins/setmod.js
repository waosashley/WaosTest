const U = require('../lib/utils');
const WarnLimit = require('../lib/warnlimit');

module.exports = {
  name: 'setmod',
  run: async ({ groupJid, senderJid, senderPn, args, getTarget, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const objetivo = getTarget();
    if (args[0]?.toLowerCase() === 'off') {
      WarnLimit.quitarMod(groupJid);
      return reply({ text: '🔕 Bot de moderación desvinculado: !warnlimit deja de leer avisos.' });
    }
    if (!objetivo) return reply({ text: 'Uso: !setmod @usuario (o !setmod off)' });
    WarnLimit.setMod(groupJid, objetivo);
    return reply({ text: `🤖 @${U.userNum(objetivo)} queda como bot de moderación para !warnlimit.`, mentions: [objetivo] });
  },
};
