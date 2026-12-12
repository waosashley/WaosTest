module.exports = {
  name: 'del',
  aliases: ['borrar'],
  run: async ({ sock, groupJid, msg, reply }) => {
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    if (!contexto?.stanzaId) return reply({ text: 'Uso: responde a un mensaje con *!del* para borrarlo.' });
    try {
      await sock.sendMessage(groupJid, {
        delete: { remoteJid: groupJid, fromMe: false, id: contexto.stanzaId, participant: contexto.participant },
      });
    } catch (e) {
      await reply({ text: '❌ No pude borrar el mensaje. ¿El bot es administrador del grupo?' });
    }
  },
};
