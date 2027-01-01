const U = require('../lib/utils');
const VerUnaVez = require('../lib/verunavez');

// Solo la dueña principal y solo con sus propios mensajes de una sola vista. Para los demás, silencio.
module.exports = {
  name: 'view',
  enPrivado: true,
  run: async ({ msg, senderJid, senderPn, reply }) => {
    if (!U.esPrincipalVerdadera(senderJid, senderPn)) return;
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    if (!ctx?.stanzaId) return reply({ text: 'Responde con !view a una foto tuya de una sola vista.' });
    if (!U.esPrincipalVerdadera(ctx.participant)) return reply({ text: '🔒 !view solo abre tus propios mensajes.' });
    const g = await VerUnaVez.buscar(ctx.stanzaId);
    if (!g) return reply({ text: '❌ No la tengo: guardo tus 5 últimas durante una hora, y WhatsApp tiene que habérmela mandado completa.' });
    return reply(g.tipo === 'audio' ? { audio: g.buffer, mimetype: g.mimetype, ptt: true } : { [g.tipo]: g.buffer, caption: '👁️ De una sola vista' });
  },
};
