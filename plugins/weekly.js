const E = require('../lib/economy');

module.exports = {
  name: 'weekly',
  public: true,
  aliases: ['semanal'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    E.perfil(groupJid, senderJid, msg.pushName);
    const r = E.reclamarPeriodo(groupJid, senderJid, 'ultimoSemanal', E.SEMANA_MS, E.SEMANAL_MONEDAS);
    if (r.espera) return reply({ text: `⏳ Ya cobraste esta semana. Vuelve en ${E.formatoTiempo(r.espera)}.` });
    return reply({ text: `🗓️ Cobraste tu recompensa semanal: *${r.monedas}* monedas.` });
  },
};
