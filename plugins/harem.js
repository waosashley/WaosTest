const U = require('../lib/utils');
const G = require('../lib/gacha');

module.exports = {
  name: 'harem',
  public: true,
  run: async ({ groupJid, senderJid, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const { lista, total } = G.harem(groupJid, senderJid);
    const cabecera = `🌸 Harem de @${U.userNum(senderJid)}\nValor total: *${total}*`;
    if (!lista.length) return reply({ text: `${cabecera}\n\nAún no tienes waifus. Usa *!rw* y reclámalas con *!c*.`, mentions: [senderJid] });
    const filas = lista.map((p, i) => `${i + 1}. *${p.nombre}* · ${p.valor} · ${p.fuente}`);
    return reply({ text: `${cabecera}\n\n${filas.join('\n')}`, mentions: [senderJid] });
  },
};
