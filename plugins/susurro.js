const U = require('../lib/utils');

// Mensaje dentro del grupo que solo ve la persona mencionada. Uso: !susurro @usuario texto
// Respondiendo a un medio (imagen, video, sticker, audio, documento) reenvía ese medio en privado.
module.exports = {
  name: 'susurro',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: 'A1' });
    const objetivo = U.getMentionedJid(msg);
    const texto = commandText.replace(/^\S+\s*/, '').replace(/^@\S+\s*/, '').trim();
    const citado = U.getQuotedMedia(msg);
    if (!objetivo || (!texto && !citado)) return reply({ text: 'Uso: !susurro @usuario <texto> (o responde a un medio)' });
    const contenido = citado ? { [`${citado.type}Message`]: citado.media } : { extendedTextMessage: { text: texto } };
    try {
      await U.relayPrivadoEnGrupo(sock, groupJid, objetivo, contenido);
    } catch (e) {
      console.error('[SUSURRO]', e.message);
      return reply({ text: '❌' });
    }
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const borrar = [{ remoteJid: groupJid, fromMe: false, id: msg.key.id, participant: msg.key.participant }];
    if (citado && ctx?.stanzaId) borrar.push({ remoteJid: groupJid, fromMe: false, id: ctx.stanzaId, participant: ctx.participant });
    for (const key of borrar) await sock.sendMessage(groupJid, { delete: key }).catch(() => {});
  },
};
