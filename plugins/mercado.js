const E = require('../lib/economy');
const M = require('../lib/mercado');


module.exports = {
  name: 'mercado',
  public: true,
  aliases: ['bolsa'],
  run: async ({ groupJid, reply }) => {
    if (!E.activa(groupJid)) return;
    return reply({ text: M.resumenGrupo(groupJid) });
  },
};
