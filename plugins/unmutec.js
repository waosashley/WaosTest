const U = require('../lib/utils');
const Mutes = require('../lib/mutes');
module.exports = {
  name: 'unmutec',
  aliases: ['desilenciarc'],
  run: async ({ sock, groupJid, getTarget, reply }) => {
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !unmutec @usuario (desde un grupo de la comunidad)' });
    const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
    if (!comunidad) return reply({ text: '❌ Este grupo no pertenece a una comunidad.' });
    if (!Mutes.desmutear(comunidad, target)) return reply({ text: 'Ese usuario no tiene silencio de comunidad.', mentions: [target] });
    return reply({ text: `🔊 @${target.split('@')[0]} desilenciado en toda la comunidad.`, mentions: [target] });
  },
};
