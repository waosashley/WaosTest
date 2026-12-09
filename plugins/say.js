const U = require('../lib/utils');

// Solo la dueña principal y VIP. Envía el texto tal cual, respetando espacios.
module.exports = {
  name: 'say',
  run: async ({ sock, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });
    const texto = commandText.replace(/^[!.]\S+\s?/, '');
    if (!texto.trim()) return reply({ text: 'Uso: !say <texto>' });
    await sock.sendMessage(groupJid, { text: texto });
  },
};
