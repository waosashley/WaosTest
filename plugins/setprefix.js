const U = require('../lib/utils');

// Solo la dueña principal cambia el prefijo: un único símbolo que no sea letra, número ni espacio.
module.exports = {
  name: 'setprefix',
  run: async ({ senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede cambiar el prefijo.' });
    const nuevo = args[0] || '';
    if (!/^[^\p{L}\p{N}\s]$/u.test(nuevo)) {
      return reply({ text: `Uso: ${U.getPrefix()}setprefix <símbolo> (un solo símbolo, ej. ${U.getPrefix()}setprefix #)` });
    }
    U.setPrefix(nuevo);
    return reply({ text: `✅ Prefijo cambiado a ${nuevo}. Ahora los comandos empiezan por ${nuevo} (ej. ${nuevo}menu).` });
  },
};
