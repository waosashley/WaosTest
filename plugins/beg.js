const E = require('../lib/economy');

module.exports = {
  name: 'beg',
  public: true,
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return;
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoMendigar, E.MENDIGAR_MS);
    if (espera > 0) return reply({ text: `🙇 Nadie te escucha ahora. Vuelve a pedir en ${E.formatoTiempo(espera)}.` });
    const limosna = E.aleatorio(E.MENDIGAR_MIN, E.MENDIGAR_MAX);
    E.guardarPerfil(groupJid, senderJid, { wallet: p.wallet + limosna, ultimoMendigar: Date.now() });
    return reply({ text: `🙏 Un desconocido se compadeció y te dio *${limosna}* monedas.` });
  },
};
