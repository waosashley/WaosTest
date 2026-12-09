const { textoDe } = require('../lib/texto');

module.exports = {
  name: 'reverso',
  public: true,
  run: async ({ args, msg, reply }) => {
    const texto = textoDe(args, msg);
    if (!texto) return reply({ text: 'Uso: !reverso <texto> (o responde a un mensaje)' });
    return reply({ text: [...texto].reverse().join('') });
  },
};
