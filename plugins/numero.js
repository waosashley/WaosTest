const U = require('../lib/utils');

const USO = 'Uso (solo owner): responde a un mensaje o menciona a alguien con *!numero*.';

function contextInfo(msg) {
  const m = msg.message || {};
  return m.extendedTextMessage?.contextInfo
    || m.imageMessage?.contextInfo
    || m.videoMessage?.contextInfo
    || m.audioMessage?.contextInfo
    || m.documentMessage?.contextInfo
    || m.stickerMessage?.contextInfo
    || null;
}

module.exports = {
  name: 'numero',
  aliases: ['num'],
  run: async ({ sock, msg, senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });

    const ctx = contextInfo(msg);
    const objetivo = ctx?.participant || ctx?.mentionedJid?.[0] || null;
    if (!objetivo) return reply({ text: USO });

    const base = objetivo.split('@')[0].split(':')[0];
    if (objetivo.endsWith('@s.whatsapp.net')) {
      return reply({ text: `📱 Número: +${base}\nJID: ${objetivo}` });
    }
    if (!objetivo.endsWith('@lid')) return reply({ text: `❌ JID no reconocido: ${objetivo}` });

    try {
      const pn = await sock.signalRepository.lidMapping.getPNForLID(objetivo);
      if (!pn) return reply({ text: `❌ No tengo el número asociado a ${objetivo}.` });
      const numero = pn.split('@')[0].split(':')[0];
      return reply({ text: `📱 Número: +${numero}\nLID: ${objetivo}` });
    } catch (e) {
      console.error('[NUMERO]', e);
      return reply({ text: `❌ Error al resolver el número: ${String(e.message || e).slice(0, 120)}` });
    }
  },
};
