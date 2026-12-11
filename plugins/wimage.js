const fs = require('fs');
const G = require('../lib/gacha');
const A = require('../lib/anilist');

// Busca un personaje de AniList por nombre y muestra su vista previa. Lo guarda en el grupo para que !winfo lo encuentre.
module.exports = {
  name: 'wimage',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const nombre = (args || []).join(' ').trim();
    if (!nombre) return reply({ text: 'Uso: *!wimage (nombre de personaje)*' });

    let encontrado;
    try {
      encontrado = await A.buscarPersonaje(nombre);
    } catch (e) {
      console.error('[WIMAGE-ANILIST]', e.message);
      return reply({ text: '🔎 No pude buscar en AniList ahora. Intenta de nuevo en unos segundos.' });
    }
    if (!encontrado) return reply({ text: `❌ No encontré ningún personaje parecido a *${nombre}*.` });

    const p = G.crearExterno(groupJid, encontrado.datos, encontrado.imagen, senderJid);
    return sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p)),
      caption: `${G.textoFicha(p)}\n🔍 Vista previa, no se puede reclamar`,
      mentions: p.duenoJid ? [p.duenoJid] : [],
    }, { quoted: msg });
  },
};
