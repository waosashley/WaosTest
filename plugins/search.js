const U = require('../lib/utils');
const Nombres = require('../lib/nombres');

const USO = 'Uso (solo owner): *!search <número>* o responde/menciona a alguien con *!search*.';

function objetivoDelMensaje(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo || msg.message?.stickerMessage?.contextInfo || null;
  return U.getMentionedJid(msg) || ctx?.participant || null;
}

module.exports = {
  name: 'search',
  run: async ({ sock, msg, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });

    const digitos = (args[0] || '').replace(/\D/g, '');
    const citado = digitos.length >= 7 ? null : objetivoDelMensaje(msg);
    if (!citado && digitos.length < 7) return reply({ text: USO });

    // PN y LID del objetivo, sea cual sea el que llegó
    let pn = null;
    let lid = null;
    if (citado?.endsWith('@lid')) {
      lid = citado;
      pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(citado).catch(() => null);
    } else {
      pn = citado || `${digitos}@s.whatsapp.net`;
      lid = await sock.signalRepository?.lidMapping?.getLIDForPN?.(pn).catch(() => null);
    }

    const nombre = await Nombres.obtener(sock, lid || pn);
    const numero = pn ? U.userNum(pn) : null;
    const existe = numero
      ? await sock.onWhatsApp(numero).then(r => !!r?.[0]?.exists).catch(() => null)
      : null;

    const lineas = [
      `📱 Número: ${numero ? `+${numero}` : 'desconocido'}`,
      `👤 Nombre guardado: ${nombre || 'no guardado'}`,
      `🔗 LID: ${lid || 'no encontrado'}`,
      `📋 Registrado: ${nombre ? 'sí' : 'no'}`,
      `✅ En WhatsApp: ${existe === null ? 'no se pudo comprobar' : existe ? 'sí' : 'no'}`,
    ];
    return reply({ text: lineas.join('\n') });
  },
};
