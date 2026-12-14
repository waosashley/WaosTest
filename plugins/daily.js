const E = require('../lib/economy');

module.exports = {
  name: 'daily',
  public: true,
  aliases: ['diario'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    E.perfil(groupJid, senderJid, msg.pushName);
    const r = E.reclamarDiario(groupJid, senderJid);
    if (r.espera) return reply({ text: `⏳ Ya cobraste hoy. Vuelve en ${E.formatoTiempo(r.espera)}.` });
    return reply({ text: `🎁 Cobraste *${r.monedas}* monedas. Racha: ${r.racha} día${r.racha === 1 ? '' : 's'} seguidos.` });
  },
};
