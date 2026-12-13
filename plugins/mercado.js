const E = require('../lib/economy');
const M = require('../lib/mercado');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'mercado',
  public: true,
  aliases: ['acciones', 'bolsa'],
  run: async ({ groupJid, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    return reply({ text: M.resumenGrupo(groupJid) });
  },
};
