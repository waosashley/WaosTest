const U = require('../lib/utils');

// Solo la dueña principal cambia el nombre que aparece como título de los menús.
module.exports = {
  name: 'setbotname',
  aliases: ['name'],
  run: async ({ senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede cambiar el nombre del bot.' });
    const nuevo = args.join(' ').trim();
    if (!nuevo) return reply({ text: `Uso: ${U.getPrefix()}setbotname <nombre> (ej. ${U.getPrefix()}setbotname ★~-†SFrдпz†-~★)` });
    if (nuevo.length > 60) return reply({ text: '❌ El nombre no puede pasar de 60 caracteres.' });
    U.setBotName(nuevo);
    return reply({ text: `✅ Nombre del bot cambiado a: ${nuevo}` });
  },
};
