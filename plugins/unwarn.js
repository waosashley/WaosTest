const U = require('../lib/utils');

module.exports = {
  name: 'unwarn',
  aliases: ['delwarn', 'deladvertir'],
  run: async ({ groupJid, senderJid, getTarget, reply }) => {
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !unwarn @usuario' });
    const key = `${groupJid}:${target}`;
    if (!U.warns[key]) return reply({ text: `@${U.userNum(target)} no tiene advertencias.`, mentions: [target] });
    delete U.warns[key];
    U.saveJSON('warns.json', U.warns);
    await reply({ text: `✅ Advertencias de @${U.userNum(target)} eliminadas.`, mentions: [target] });
  },
};
