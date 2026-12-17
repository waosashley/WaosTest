const fs = require('fs');
const G = require('../lib/gacha');
const A = require('../lib/anilist');

// Vista previa de una waifu registrada, o de AniList si no está en el grupo. No registra un roll, así que no se puede reclamar con !c.
module.exports = {
  name: 'winfo',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const nombre = (args || []).join(' ').trim();
    if (!nombre) return reply({ text: 'Uso: *!winfo (nombre de personaje)*' });
    const res = G.buscar(groupJid, nombre);
    let p = res.personaje;
    if (!p && !res.ambiguos) {
      try {
        const encontrado = await A.buscarPersonaje(nombre);
        if (encontrado) p = G.crearExterno(groupJid, encontrado.datos, encontrado.imagen, senderJid);
      } catch (e) {
        console.error('[WINFO-ANILIST]', e.message);
      }
    }
    if (!p) return reply({ text: res.ambiguos ? G.mensajeBusqueda(res, nombre) : `❌ No encontré ningún personaje llamado *${nombre}*.` });
    const total = G.imagenesDe(p).length;
    const mentions = p.duenoJid ? [p.duenoJid] : [];
    for (let i = 0; i < total; i++) {
      const caption = i === 0
        ? `${G.textoFicha(p)}\n🔍 Vista previa, no se puede reclamar`
        : `🖼️ *${p.nombre}* · imagen ${i + 1}/${total}`;
      await sock.sendMessage(groupJid, {
        image: fs.readFileSync(G.rutaImagen(p, i)),
        caption,
        mentions,
      }, { quoted: msg });
    }
  },
};
