const U = require('../lib/utils');

// Envía un mensaje dentro del grupo que solo ve el usuario mencionado. Uso: !susurro @usuario texto
module.exports = {
  name: 'susurro',
  run: async ({ sock, groupJid, senderJid, senderPn, msg, commandText, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    }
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
