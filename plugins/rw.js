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
    if (espera > 0) return reply({ text: `⏳ Debes esperar ${G.formatoTiempo(espera)} para volver a girar la ruleta.` });
    G.marcarCooldown(groupJid, senderJid, 'rw');
    // Fuentes con la misma probabilidad: personalizadas (!gacha add) y AniList.
    const fuentes = ['anilist'];
    if (G.personalizados(groupJid).length) fuentes.push('personalizado');
    let p = null;
    if (fuentes[Math.floor(Math.random() * fuentes.length)] === 'anilist') {
      try {
        const { datos, imagen } = await A.aleatorioPersonaje();
        p = G.crearExterno(groupJid, datos, imagen);
      } catch (e) {
        console.error('[RW-ANILIST]', e.message);
      }
    }
    if (!p) p = G.aleatorioPersonalizado(groupJid);
    if (!p) return reply({ text: '🎴 No pude obtener una waifu ahora. Intenta de nuevo en unos segundos.' });
    const mentions = p.duenoJid ? [p.duenoJid] : [];
    const enviado = await sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p)),
      caption: G.textoFicha(p),
      mentions,
    }, { quoted: msg });
    G.registrarRoll(enviado.key.id, { groupJid, personajeId: p.id, autor: senderJid, creado: Date.now() });
  },
};
