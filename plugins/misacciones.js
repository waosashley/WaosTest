const E = require('../lib/economy');
const M = require('../lib/mercado');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'misacciones',
  public: true,
  aliases: [],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    E.perfil(groupJid, senderJid, msg.pushName);
    return reply({ text: M.misAcciones(groupJid, senderJid) });
  },
};
