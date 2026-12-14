const U = require('../lib/utils');

module.exports = {
  name: 'addvip',
  run: async ({ sock, senderJid, senderPn, getTarget, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la dueña principal del bot puede usar este comando.' });
    }
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !addvip @usuario' });

    U.addBotOwner(...(await U.jidsDeUsuario(sock, target)));
    return reply({ text: `✅ @${U.userNum(target)} ahora es VIP del bot.`, mentions: [target] });
  },
};
