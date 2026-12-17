const G = require('../lib/gacha');
const A = require('../lib/anilist');
const { enviarFicha } = require('../lib/gachacard');

module.exports = {
  name: 'rw',
  aliases: ['rollwaifu'],
  public: true,
  run: async ({ sock, groupJid, senderJid, args, isOwner, reply }) => {
    if (args?.[0]?.toLowerCase() === 'test') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner puede usar *!rw test*.' });
      const nombre = args.slice(1).join(' ').trim();
      if (!nombre) return reply({ text: 'Uso: *!rw test (nombre de personaje)*' });
      const res = G.buscar(groupJid, nombre);
      if (!res.personaje) return reply({ text: G.mensajeBusqueda(res, nombre) });
      // Vista previa: no gasta cooldown ni registra roll, así que el botón "Reclamar" no funcionará.
      await reply({ text: '🧪 Vista previa de !rw (test): el botón no va a funcionar.' });
      await enviarFicha(sock, groupJid, res.personaje, res.personaje.duenoJid ? [res.personaje.duenoJid] : []);
      return;
    }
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
    const id = await enviarFicha(sock, groupJid, p, mentions);
    G.registrarRoll(id, { groupJid, personajeId: p.id, autor: senderJid, tipo: 'waifu', creado: Date.now() });
  },
};
