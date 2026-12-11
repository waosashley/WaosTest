const U = require('../lib/utils');
const G = require('../lib/gacha');

module.exports = {
  name: 'givegame',
  public: true,
  run: async ({ msg, groupJid, senderJid, args, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const destino = U.getMentionedJid(msg);
    const nombre = args.filter(a => !a.startsWith('@')).join(' ').trim();
    if (!destino || !nombre) return reply({ text: 'Uso: *!givegame (nombre de juego) @usuario*' });
    if (U.userNum(destino) === U.userNum(senderJid)) return reply({ text: '❌ No puedes regalarte un juego a ti mismo.' });

    const res = G.buscar(groupJid, nombre);
    if (!res.personaje) return reply({ text: G.mensajeBusqueda(res, nombre) });
    const p = res.personaje;
    if (p.origen !== 'rawg') return reply({ text: `❌ *${p.nombre}* no es un juego. Para regalar waifus usa *!givechar*.` });
    if (!G.esDueno(p, senderJid)) return reply({ text: `❌ *${p.nombre}* no está en tu colección.` });

    G.reclamar(groupJid, p, destino, senderJid);
    return reply({
      text: `🎁 @${U.userNum(senderJid)} le regaló el juego *${p.nombre}* a @${U.userNum(destino)}.`,
      mentions: [senderJid, destino],
    });
  },
};
