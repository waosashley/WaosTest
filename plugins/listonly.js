const Only = require('../lib/only');

module.exports = {
  name: 'listonly',
  run: async ({ isOwner, reply }) => {
    if (!isOwner) return;
    return reply({ text: Only.listaTexto() });
  },
};
