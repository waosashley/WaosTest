const { GAMES, PACKS, ALIASES, sendArcade, listText } = require('@qadeer-xtech/rich/games');
const U = require('../lib/utils');
const { enviarHtml } = require('../lib/enviar-html');
const { conMusica } = require('../lib/musica-batalla');
const BATALLA = new Set(['empleo', 'corazon']);
const { construirMenu } = require('../lib/menu-arcade');

GAMES.hillclimb = { tab: 'Hill Climb', name: 'Hill Climb', html: require('../lib/juegos-hillclimb') };
GAMES.temple = { tab: 'Temple Run', name: 'Temple Run', html: require('../lib/juegos-temple') };
GAMES.empleo = { tab: 'Empleo', name: 'Solicitud de Empleo', html: require('../lib/juegos-jefe') };
GAMES.corazon = { tab: 'Corazón', name: 'Corazón', html: require('../lib/juegos-corazon') };
GAMES.ajedrez = { tab: 'Ajedrez', name: 'Ajedrez', html: require('../lib/juegos-ajedrez') };
const JUEGO_ALIAS = { undertale: 'corazon' };

module.exports = {
  name: 'juegos',
  aliases: ['arcade'],
  public: true,
  run: async ({ sock, msg, groupJid, args }) => {
    const jid = groupJid || msg.key.remoteJid;
    const prefijo = U.getPrefix();
    const pedido = (args[0] || '').toLowerCase();
    if (!pedido) {
      await enviarHtml(sock, jid, construirMenu(U.getBotName()), { titulo: 'Arcade' });
      return;
    }
    const clave = JUEGO_ALIAS[pedido] ?? ALIASES[pedido] ?? pedido;

    if (GAMES[clave]) {
      const html = BATALLA.has(clave) ? conMusica(GAMES[clave].html) : GAMES[clave].html;
      await enviarHtml(sock, jid, html, { titulo: GAMES[clave].name });
      return;
    }
    if (!PACKS[clave]) {
      await sock.sendMessage(jid, { text: 'Juego o pack no encontrado.\n\n' + listText(prefijo) });
      return;
    }

    await sendArcade(sock, jid, clave, { prefix: prefijo });
  }
};
