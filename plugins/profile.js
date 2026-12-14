const U = require('../lib/utils');

const ROLES = ['owner', 'vip'];
const DUENA = ['dueña', 'duena'];

// La dueña principal se hace pasar por owner o VIP hasta que escribe !profile dueña (se pierde al reiniciar el bot).
module.exports = {
  name: 'profile',
  privado: true,
  run: async ({ senderJid, senderPn, args, reply }) => {
    if (!U.esPrincipalVerdadera(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar esto.' });

    const modo = (args[0] || '').toLowerCase();
    if (DUENA.includes(modo)) {
      U.quitarSimulacion(senderJid, senderPn);
      return reply({ text: '👑 Volviste a tu modo dueña.' });
    }
    if (!ROLES.includes(modo)) return reply({ text: 'Uso: *!profile owner|vip* para actuar como owner o VIP, y *!profile dueña* para volver.' });
    U.simularRol(modo, senderJid, senderPn);
    return reply({ text: `🎭 Ahora actúas como *${modo}*. Escribe *!profile dueña* para volver.` });
  },
};

