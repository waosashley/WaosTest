const U = require('../lib/utils');

module.exports = {
  name: 'delvip',
  run: async ({ sock, senderJid, senderPn, getTarget, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la dueña principal del bot puede usar este comando.' });
    }
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !delvip @usuario' });
    if (U.esPrincipalReal(target)) return reply({ text: '❌ No se puede quitar a la dueña principal.' });

    U.removeBotOwner(...(await U.jidsDeUsuario(sock, target)));
    return reply({ text: `✅ @${U.userNum(target)} ya no es VIP del bot.`, mentions: [target] });
  },
};
