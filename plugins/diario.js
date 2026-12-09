const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'diario',
  public: true,
  aliases: ['daily'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoDiario, E.DIARIO_MS);
    if (espera > 0) return reply({ text: `⏳ Ya cobraste hoy. Vuelve en ${E.formatoTiempo(espera)}.` });
    E.guardarPerfil(groupJid, senderJid, { saldo: p.saldo + E.DIARIO_MONEDAS, ultimoDiario: Date.now() });
    return reply({ text: `🎁 Cobraste *${E.DIARIO_MONEDAS}* monedas. Saldo: ${p.saldo + E.DIARIO_MONEDAS}.` });
  },
};
