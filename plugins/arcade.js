const { GAMES, PACKS, ALIASES, sendArcade, listText } = require('@qadeer-xtech/rich/games');
const U = require('../lib/utils');
const { enviarHtml } = require('../lib/enviar-html');

GAMES.hillclimb = { tab: 'Hill Climb', name: 'Hill Climb', html: require('../lib/juegos-hillclimb') };
GAMES.temple = { tab: 'Temple Run', name: 'Temple Run', html: require('../lib/juegos-temple') };
GAMES.empleo = { tab: 'Empleo', name: 'Solicitud de Empleo', html: require('../lib/juegos-jefe') };
GAMES.corazon = { tab: 'Corazón', name: 'Corazón', html: require('../lib/juegos-corazon') };
const JUEGO_ALIAS = { undertale: 'corazon' };

module.exports = {
  name: 'juegos',
  aliases: ['arcade'],
  run: async ({ sock, msg, groupJid, args }) => {
    const jid = groupJid || msg.key.remoteJid;
    const prefijo = U.getPrefix();
    if ((args[0] || '').toLowerCase() === 'html') {
      const juego = JUEGO_ALIAS[(args[1] || '').toLowerCase()] ?? (args[1] || '').toLowerCase();
      if (GAMES[juego]) {
        await enviarHtml(sock, jid, GAMES[juego].html);
        return;
      }
    }
    const pedido = (args[0] || '').toLowerCase();
    const clave = JUEGO_ALIAS[pedido] ?? ALIASES[pedido] ?? pedido;

    if (!PACKS[clave] && GAMES[clave]) {
      PACKS[clave] = { title: GAMES[clave].name, games: [clave] };
    }
    if (!PACKS[clave]) {
      await sock.sendMessage(jid, { text: 'Juego o pack no encontrado.\n\n' + listText(prefijo) });
      return;
    }

    await sendArcade(sock, jid, clave, { prefix: prefijo });
  }
};
