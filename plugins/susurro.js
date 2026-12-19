const U = require('../lib/utils');

// Mensaje dentro del grupo que solo ve la persona mencionada. Uso: !susurro @usuario texto
module.exports = {
  name: 'susurro',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const objetivo = U.getMentionedJid(msg);
    const texto = commandText.replace(/^\S+\s*/, '').replace(/^@\S+\s*/, '').trim();
    if (!objetivo || !texto) return reply({ text: 'Uso: !susurro @usuario <texto>' });
    try {
      await U.relayPrivadoEnGrupo(sock, groupJid, objetivo, { extendedTextMessage: { text: texto } });
    } catch (e) {
      console.error('[SUSURRO]', e.message);
      return reply({ text: '❌ No pude enviar el mensaje privado dentro del grupo.' });
    }
  },
};
