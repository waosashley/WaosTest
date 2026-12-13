const E = require('../lib/economy');
const M = require('../lib/mercado');


module.exports = {
  name: 'cartera',
  public: true,
  aliases: ['portafolio', 'historial'],
  run: async ({ groupJid, senderJid, msg, args, command, reply }) => {
    if (!E.activa(groupJid)) return;
    E.perfil(groupJid, senderJid, msg.pushName);
    const verHistorial = command === 'historial' || (args[0] || '').toLowerCase() === 'historial';
    const texto = verHistorial ? M.historialCartera(groupJid, senderJid) : M.resumenCartera(groupJid, senderJid);
    return reply({ text: texto });
  },
};
