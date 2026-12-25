const U = require('../lib/utils');
const Warns = require('../lib/warns');

module.exports = {
  name: 'unwarn',
  aliases: ['delwarn', 'deladvertir'],
  run: async ({ groupJid, senderJid, getTarget, reply }) => {
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !unwarn @usuario' });
    if (!Warns.quitar(groupJid, target)) return reply({ text: `@${U.userNum(target)} no tiene advertencias.`, mentions: [target] });
    await reply({ text: `✅ Advertencias de @${U.userNum(target)} eliminadas.`, mentions: [target] });
  },
};
