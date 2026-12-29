const Only = require('../lib/only');

module.exports = {
  name: 'listonly',
  run: async ({ isOwner, reply, abierto }) => {
    if (!isOwner && !abierto) return;
    return reply({ text: Only.listaTexto() });
  },
};
