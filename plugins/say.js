const U = require('../lib/utils');
const Nombres = require('../lib/nombres');

// Solo la dueña principal y VIP. Envía el texto tal cual, respetando espacios.
module.exports = {
  name: 'say',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });
    const texto = commandText.replace(/^\S+\s?/, '');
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
    const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
    // Las menciones se envían con su JID para que WhatsApp muestre el nombre y no el número en crudo
    const mencionados = [...(ctxInfo?.mentionedJid || [])];
    let mensaje = texto;
    if (mencionados.length) {
      let i = 0;
      mensaje = texto.replace(/@\S+/g, tok => (i < mencionados.length ? `@${U.userNum(mencionados[i++])}` : tok));
    }
    // Número entre comillas (ej. "521234567890") → @número, mencionando a ese usuario
    const numeroCitado = mensaje.match(/"\s*\+?(\d[\d\s-]{6,19})\s*"/);
    if (numeroCitado) {
      const digitos = numeroCitado[1].replace(/\D/g, '');
      const jidTecleado = `${digitos}@s.whatsapp.net`;
      // Mencionar la cuenta que tiene el nombre (puede ser la variante con/sin 1 en México)
      const jid = (await Nombres.jidConNombre(sock, jidTecleado)) || jidTecleado;
      const etiqueta = (await Nombres.obtener(sock, jid)) || U.userNum(jid);
      mensaje = mensaje.replace(numeroCitado[0], `@${etiqueta}`);
      mencionados.push(jid);
    }
    await sock.sendMessage(groupJid, { text: mensaje, mentions: mencionados }, citado ? { quoted: citado } : undefined);
  },
};
