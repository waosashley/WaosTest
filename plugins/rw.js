const fs = require('fs');
const G = require('../lib/gacha');
const A = require('../lib/anilist');

module.exports = {
  name: 'rw',
  aliases: ['rollwaifu'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const espera = G.restanteCooldown(groupJid, senderJid, 'rw');
    if (espera > 0) return reply({ text: `⏳ Debes esperar *${G.formatoExacto(espera)}* para volver a girar la ruleta.` });
    G.marcarCooldown(groupJid, senderJid, 'rw');
    // Cada personalizado (!gacha add) tiene su probabilidad 1/N; si ninguno sale, la tirada es de AniList.
    let p = G.tiradaPersonalizada(groupJid);
    if (!p) {
      try {
        const { datos, imagen } = await A.aleatorioPersonaje();
        p = G.crearExterno(groupJid, datos, imagen, senderJid);
      } catch (e) {
        console.error('[RW-ANILIST]', e.message);
        return reply({ text: '🎴 No pude obtener una waifu ahora. Intenta de nuevo en unos segundos.' });
      }
    }
    const mentions = p.duenoJid ? [p.duenoJid] : [];
    const enviado = await sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p)),
      caption: G.textoFicha(p),
      mentions,
    }, { quoted: msg });
    G.registrarRoll(enviado.key.id, { groupJid, personajeId: p.id, autor: senderJid, tipo: 'waifu', creado: Date.now() });
  },
};
