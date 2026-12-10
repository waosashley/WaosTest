const fs = require('fs');
const G = require('../lib/gacha');

// Vista previa de una waifu registrada. No registra un roll, así que no se puede reclamar con !c.
module.exports = {
  name: 'winfo',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const nombre = (args || []).join(' ').trim();
    if (!nombre) return reply({ text: 'Uso: *!winfo (nombre de personaje)*' });
    const res = G.buscar(groupJid, nombre);
    if (!res.personaje) return reply({ text: G.mensajeBusqueda(res, nombre) });
    const p = res.personaje;
    return sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p)),
      caption: `${G.textoFicha(p)}\n🔍 Vista previa, no se puede reclamar`,
      mentions: p.duenoJid ? [p.duenoJid] : [],
    }, { quoted: msg });
  },
};
