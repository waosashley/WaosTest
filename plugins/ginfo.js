const U = require('../lib/utils');
const G = require('../lib/gacha');

// Estado de tus acciones de gacha en este grupo: si ya puedes girar, votar o reclamar, y cuánto falta si no.
module.exports = {
  name: 'ginfo',
  public: true,
  run: async ({ groupJid, senderJid, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const lineas = G.estadoCooldowns(groupJid, senderJid).map(a =>
      a.espera > 0
        ? `${a.etiqueta}\n   ⏳ Falta *${G.formatoExacto(a.espera)}*`
        : `${a.etiqueta}\n   ✅ Ya puedes usarlo`
    );
    return reply({
      text: `╭─────────────────╮\n   🎴 *Estado del gacha*\n╰─────────────────╯\n👤 @${U.userNum(senderJid)}\n\n${lineas.join('\n\n')}`,
      mentions: [senderJid],
    });
  },
};
