const U = require('../lib/utils');

// Botón "Dar Warn" de la alerta de un sticker baneado: envía el #warn en el grupo donde se borró.
// Se ejecuta desde el grupo de alertas, por eso es public y valida admin del grupo de origen.
module.exports = {
  name: 'dwarn',
  public: true,
  run: async ({ sock, senderJid, senderPn, args, reply }) => {
    const [origen, objetivo] = args;
    const owner = U.isBotOwner(senderJid, senderPn);
    const admin = origen?.endsWith('@g.us') && await U.isSenderAdmin(sock, origen, senderJid).catch(() => false);
    if (!owner && !admin) return reply({ text: '🔒 Solo admins del grupo donde se borró el sticker pueden dar warn.' });
    if (!origen?.endsWith('@g.us') || !objetivo) return reply({ text: 'Uso: !dwarn <grupo> <usuario>' });

    const plantilla = U.STICKER_WARN_TEMPLATE;
    if (!plantilla) return reply({ text: '⚠️ Los warns por stickers están desactivados (STICKER_WARN_TEMPLATE vacío).' });
    await sock.sendMessage(origen, {
      text: plantilla.replaceAll('{user}', U.userNum(objetivo)),
      mentions: [objetivo],
    });
    return reply({ text: `✅ Warn dado a @${U.userNum(objetivo)} en el grupo donde se borró el sticker.`, mentions: [objetivo] });
  },
};
