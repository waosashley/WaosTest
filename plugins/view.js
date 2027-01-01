const VerUnaVez = require('../lib/verunavez');

// Abierto a todos: cualquiera puede abrir un mensaje de una sola vista citado, suyo o ajeno.
module.exports = {
  name: 'view',
  enPrivado: true,
  public: true,
  run: async ({ msg, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    if (!ctx?.stanzaId) return reply({ text: 'Responde con !view a un mensaje de una sola vista (foto, video o audio).' });
    const g = await VerUnaVez.buscar(ctx.stanzaId);
    if (!g) return reply({ text: '❌ No la tengo: guardo las últimas durante una hora, y WhatsApp tiene que habérmela mandado completa.' });
    return reply(g.tipo === 'audio' ? { audio: g.buffer, mimetype: g.mimetype, ptt: true } : { [g.tipo]: g.buffer });
  },
};
