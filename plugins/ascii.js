const { textoDe } = require('../lib/texto');

module.exports = {
  name: 'ascii',
  public: true,
  run: async ({ args, msg, reply }) => {
    const texto = textoDe(args, msg);
    if (!texto) return reply({ text: 'Uso: !ascii <texto> (o responde a un mensaje)' });
    // Cada carácter como su código ASCII/Unicode, separado por espacios
    return reply({ text: [...texto].map(c => c.codePointAt(0)).join(' ') });
  },
};
