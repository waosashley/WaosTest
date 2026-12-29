const U = require('../lib/utils');
const D = require('../lib/descargas');

// Solo la dueña principal. Guarda en la misma lista que !download (usa !download list / get).
module.exports = {
  name: 'mediafire',
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    const enlace = args.join(' ').trim();
    if (!enlace) return reply({ text: 'Uso: *!mediafire <enlace de mediafire.com>*. El resultado queda en *!download list*.' });
    if (!D.esMediafire(enlace)) return reply({ text: '❌ Ese enlace no es de mediafire.com.' });
    try {
      const item = await D.descargar(enlace);
      return reply({ text: `✅ Guardado como #${item.id}: ${item.nombre} (${item.tipo}). Enviar con *!download get ${item.id}*.` });
    } catch (e) {
      console.error('[MEDIAFIRE]', e.message);
      return reply({ text: `❌ MediaFire no me dejó descargarlo: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
