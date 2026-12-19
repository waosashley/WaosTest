const U = require('../lib/utils');

// Mensaje dentro del grupo que solo ve la persona mencionada. Uso: !susurro @usuario texto
module.exports = {
  name: 'susurro',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: 'A1' });
    const objetivo = U.getMentionedJid(msg);
    const texto = commandText.replace(/^\S+\s*/, '').replace(/^@\S+\s*/, '').trim();
    if (!objetivo || !texto) return reply({ text: 'Uso: !susurro @usuario <texto>' });
    try {
      await U.relayPrivadoEnGrupo(sock, groupJid, objetivo, {
        viewOnceMessageV2Extension: {
          message: {
            extendedTextMessage: { text: texto, viewOnce: true },
          },
        },
      });
    } catch (e) {
      console.error('[SUSURRO]', e.message);
      return reply({ text: '❌' });
    }
  },
};
