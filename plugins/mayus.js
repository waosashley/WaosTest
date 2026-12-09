const { textoDe } = require('../lib/texto');

module.exports = {
  name: 'mayus',
  public: true,
  run: async ({ args, msg, reply }) => {
    const texto = textoDe(args, msg);
    if (!texto) return reply({ text: 'Uso: !mayus <texto> (o responde a un mensaje)' });
    return reply({ text: texto.toUpperCase() });
  },
};
