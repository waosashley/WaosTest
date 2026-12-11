const U = require('../lib/utils');
const G = require('../lib/gacha');

module.exports = {
  name: 'vote',
  public: true,
  run: async ({ groupJid, senderJid, args, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!vote (nombre de personaje)*' });
    const espera = G.restanteCooldown(groupJid, senderJid, 'voto');
    if (espera > 0) return reply({ text: `⏳ Ya votaste. Puedes volver a votar en *${G.formatoExacto(espera)}*.` });
    const res = G.buscar(groupJid, texto);
    if (!res.personaje) return reply({ text: G.mensajeBusqueda(res, texto) });
    const p = res.personaje;
    const sumado = G.votar(groupJid, p, senderJid);
    return reply({
      text: `🗳️ @${U.userNum(senderJid)} votó por *${p.nombre}* (+${sumado}). Ahora vale *${p.valor}*.`,
      mentions: [senderJid],
    });
  },
};
