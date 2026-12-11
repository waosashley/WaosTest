const U = require('../lib/utils');
const G = require('../lib/gacha');

module.exports = {
  name: 'col',
  aliases: ['colección', 'coleccion'],
  public: true,
  run: async ({ msg, groupJid, senderJid, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const objetivo = U.getMentionedJid(msg) || senderJid;
    const { lista, total } = G.harem(groupJid, objetivo, 'juego');
    const cabecera = `🎮 Colección de juegos de @${U.userNum(objetivo)}\nValor total: *${total}*`;
    if (!lista.length) return reply({ text: `${cabecera}\n\nAún no tiene juegos. Usa *!rg* y reclámalos con *!c*.`, mentions: [objetivo] });
    const filas = lista.map((p, i) => `${i + 1}. *${p.nombre}* · ${p.valor} · ${p.fuente}`);
    return reply({ text: `${cabecera}\n\n${filas.join('\n')}`, mentions: [objetivo] });
  },
};
