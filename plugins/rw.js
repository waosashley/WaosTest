const fs = require('fs');
const G = require('../lib/gacha');

module.exports = {
  name: 'rw',
  aliases: ['rollwaifu'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const espera = G.restanteCooldown(groupJid, senderJid, 'rw');
    if (espera > 0) return reply({ text: `⏳ Debes esperar ${G.formatoTiempo(espera)} para volver a girar la ruleta.` });
    const p = G.aleatorioPersonalizado(groupJid);
    if (!p) return reply({ text: '🎴 Aún no hay waifus registradas en este grupo. La owner las agrega con *!gacha add*.' });
    G.marcarCooldown(groupJid, senderJid, 'rw');
    const mentions = p.duenoJid ? [p.duenoJid] : [];
    const enviado = await sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p)),
      caption: G.textoFicha(p),
      mentions,
    }, { quoted: msg });
    G.registrarRoll(enviado.key.id, { groupJid, personajeId: p.id, autor: senderJid, creado: Date.now() });
  },
};
