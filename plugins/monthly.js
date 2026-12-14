const E = require('../lib/economy');

module.exports = {
  name: 'monthly',
  public: true,
  aliases: ['mensual'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    E.perfil(groupJid, senderJid, msg.pushName);
    const r = E.reclamarPeriodo(groupJid, senderJid, 'ultimoMensual', E.MES_MS, E.MENSUAL_MONEDAS);
    if (r.espera) return reply({ text: `⏳ Ya cobraste este mes. Vuelve en ${E.formatoTiempo(r.espera)}.` });
    return reply({ text: `📅 Cobraste tu recompensa mensual: *${r.monedas}* monedas.` });
  },
};
