const Mutes = require('../lib/mutes');
module.exports = {
  name: 'unmutec',
  aliases: ['desilenciarc'],
  run: async ({ getTarget, reply }) => {
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !unmutec @usuario' });
    if (!Mutes.desmutear(Mutes.GLOBAL, target)) return reply({ text: 'Ese usuario no tiene silencio de comunidad.', mentions: [target] });
    return reply({ text: `🔊 @${target.split('@')[0]} desilenciado en toda la comunidad.`, mentions: [target] });
  },
};
