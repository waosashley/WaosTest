const U = require('../lib/utils');
const Nombres = require('../lib/nombres');

const USO = 'Uso (solo owner): *!search <número>* (ej. !search +523141425146)';

module.exports = {
  name: 'search',
  run: async ({ sock, senderJid, senderPn, args, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const digitos = (args[0] || '').replace(/\D/g, '');
    if (digitos.length < 7) return reply({ text: USO });

    const jid = `${digitos}@s.whatsapp.net`;
    const nombre = await Nombres.obtener(sock, jid);
    const lid = await sock.signalRepository?.lidMapping?.getLIDForPN?.(jid).catch(() => null);
    const existe = await sock.onWhatsApp(digitos).then(r => !!r?.[0]?.exists).catch(() => null);

    const lineas = [
      `📱 Número: +${digitos}`,
      `👤 Nombre guardado: ${nombre || 'no guardado'}`,
      `🔗 LID: ${lid || 'no encontrado'}`,
      `✅ En WhatsApp: ${existe === null ? 'no se pudo comprobar' : existe ? 'sí' : 'no'}`,
    ];
    return reply({ text: lineas.join('\n') });
  },
};
