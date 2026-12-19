const U = require('../lib/utils');
const Subbot = require('../lib/subbot');

// Desconecta el subbot y guarda la sesión; !subencender lo vuelve a conectar.
module.exports = {
  name: 'subapagar',
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });
    const cambio = Subbot.apagar();
    return reply({ text: cambio ? '🔴 Subbot apagado. Usa !subencender para volver a encenderlo.' : 'El subbot ya estaba apagado.' });
  },
};
