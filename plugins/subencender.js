const U = require('../lib/utils');
const Subbot = require('../lib/subbot');

// Vuelve a conectar el subbot con la sesión guardada por !subapagar.
module.exports = {
  name: 'subencender',
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });
    const ok = await Subbot.encender();
    return reply({ text: ok ? '🟢 Subbot encendido.' : '❌ No hay subbot vinculado. Usa !code en privado para vincularlo.' });
  },
};
