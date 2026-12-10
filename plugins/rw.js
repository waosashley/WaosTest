const fs = require('fs');
const U = require('../lib/utils');
const G = require('../lib/gacha');

// Pruebas por tipo (solo owner en modo test): !rw juego, !rw anime, !rw pelicula
const PRUEBAS = {
  anime: 'anime', animes: 'anime',
  juego: 'juego', juegos: 'juego',
  pelicula: 'pelicula', peliculas: 'pelicula',
};

module.exports = {
  name: 'rw',
  aliases: ['rollwaifu'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, isOwner, args, reply }) => {
    const prueba = args?.[0] ? PRUEBAS[U.normalizeText(args[0])] : null;
    if (prueba && !(isOwner && G.modoTest())) {
      return reply({ text: '🔒 Las pruebas por tipo (!rw anime/juego/pelicula) solo están disponibles para la owner en modo test.' });
    }
    const espera = G.restanteCooldown(groupJid, senderJid, 'rw');
    if (espera > 0) return reply({ text: `⏳ Debes esperar ${G.formatoTiempo(espera)} para volver a girar la ruleta.` });
    const p = await G.elegirParaRoll(groupJid, prueba);
    if (!p) {
      return reply({ text: prueba
        ? `❌ No pude sacar un personaje de ${prueba} ahora. Inténtalo de nuevo.`
        : '🎴 No pude sacar una waifu ahora mismo. Inténtalo de nuevo en un momento.' });
    }
    G.marcarCooldown(groupJid, senderJid, 'rw');
    const mentions = p.duenoJid ? [p.duenoJid] : [];
    const pie = prueba ? `\n🧪 Prueba: ${prueba}` : '';
    const enviado = await sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p)),
      caption: G.textoFicha(p) + pie,
      mentions,
    }, { quoted: msg });
    G.registrarRoll(enviado.key.id, { groupJid, personajeId: p.id, autor: senderJid, creado: Date.now() });
  },
};
