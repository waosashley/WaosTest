const fs = require('fs');
const G = require('../lib/gacha');
const R = require('../lib/rawg');

module.exports = {
  name: 'rg',
  aliases: ['rollgame'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const espera = G.restanteCooldown(groupJid, senderJid, 'rg');
    if (espera > 0) return reply({ text: `⏳ Debes esperar *${G.formatoExacto(espera)}* para volver a girar el juego.` });

    let p;
    try {
      const { datos, imagen } = await R.aleatorioJuego();
      p = G.crearExterno(groupJid, datos, imagen, senderJid);
    } catch (e) {
      console.error('[RG-RAWG]', e.message);
      return reply({ text: '🎮 No pude obtener un videojuego ahora. Intenta de nuevo en unos segundos.' });
    }
    G.marcarCooldown(groupJid, senderJid, 'rg');

    const mentions = p.duenoJid ? [p.duenoJid] : [];
    const enviado = await sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p)),
      caption: G.textoFicha(p),
      mentions,
    }, { quoted: msg });
    G.registrarRoll(enviado.key.id, { groupJid, personajeId: p.id, autor: senderJid, tipo: 'juego', creado: Date.now() });
  },
};
