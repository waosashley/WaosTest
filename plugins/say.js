const U = require('../lib/utils');

// Solo la dueña principal y VIP. Envía el texto tal cual, respetando espacios.
module.exports = {
  name: 'say',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });
    const texto = commandText.replace(/^[!.]\S+\s?/, '');
    if (!texto.trim()) return reply({ text: 'Uso: !say <texto>' });
    // Si se usa respondiendo a un mensaje, el texto del bot responde a ese mismo mensaje
    const citado = msg.message?.extendedTextMessage?.contextInfo?.stanzaId ? {
      key: {
        remoteJid: groupJid,
        id: msg.message.extendedTextMessage.contextInfo.stanzaId,
        participant: msg.message.extendedTextMessage.contextInfo.participant,
        fromMe: U.userNum(msg.message.extendedTextMessage.contextInfo.participant) === U.userNum(sock.user?.id),
      },
      message: msg.message.extendedTextMessage.contextInfo.quotedMessage,
    } : null;
    await sock.sendMessage(groupJid, { text: texto }, citado ? { quoted: citado } : undefined);
  },
};
