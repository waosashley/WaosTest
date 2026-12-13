const E = require('../lib/economy');
const M = require('../lib/mercado');


module.exports = {
  name: 'misacciones',
  public: true,
  aliases: [],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    E.perfil(groupJid, senderJid, msg.pushName);
    return reply({ text: M.misAcciones(groupJid, senderJid) });
  },
};
