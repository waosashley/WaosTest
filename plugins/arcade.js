const { GAMES, PACKS, ALIASES, sendArcade, listText } = require('@qadeer-xtech/rich/games');
const U = require('../lib/utils');
const { enviarHtml, enviarJuegoPantallaCompleta } = require('../lib/enviar-html');
const { conMusica } = require('../lib/musica-batalla');
const BATALLA = new Set(['empleo', 'corazon']);
const { construirMenu, seccionesArcade, textoArcade } = require('../lib/menu-arcade');
const { sendMenu } = require('./menu');

GAMES.hillclimb = { tab: 'Hill Climb', name: 'Hill Climb', html: require('../lib/juegos-hillclimb') };
GAMES.temple = { tab: 'Temple Run', name: 'Temple Run', html: require('../lib/juegos-temple') };
GAMES.empleo = { tab: 'Empleo', name: 'Solicitud de Empleo', html: require('../lib/juegos-jefe') };
GAMES.corazon = { tab: 'Corazón', name: 'Corazón', html: require('../lib/juegos-corazon') };
GAMES.ajedrez = { tab: 'Ajedrez', name: 'Ajedrez', html: require('../lib/juegos-ajedrez') };
GAMES.doom = { tab: 'Doom', name: 'Doom 3D', html: require('../lib/juegos-doom3d') };
GAMES.angry = { tab: 'Pájaros', name: 'Pájaros Furiosos', html: require('../lib/juegos-angry') };
PACKS.angry = { title: 'Pájaros Furiosos', games: ['angry'] };
GAMES.pacman = { tab: 'Pac-Man', name: 'Pac-Man', html: require('../lib/juegos-pacman') };
GAMES.tetris = { tab: 'Tetris', name: 'Tetris', html: require('../lib/juegos-tetris') };
GAMES.pvz = { tab: 'Plantas', name: 'Plantas vs Zombis', html: require('../lib/juegos-pvz') };
GAMES.piano = { tab: 'Piano', name: 'Piano Arcade', html: require('../lib/juegos-piano') };
GAMES.pianotiles = { tab: 'Piano Tiles', name: 'Piano Tiles Arcade', html: require('../lib/juegos-piano-tiles') };
GAMES.clicker = { tab: 'Núcleo Astral', name: 'Núcleo Astral', html: require('../lib/juegos-clicker') };
const TEST_AUDIO = require('../lib/test-audio');
const TEST_CAP = require('../lib/test-capacidades');
const TEST_CAP2 = require('../lib/test-capacidades2');
const TEST_SCRIPTS = require('../lib/test-scripts');
const TEST_MUSICA = require('../lib/test-musica');
const TEST_TAMANO = require('../lib/test-tamano');
const JUEGO_ALIAS = { undertale: 'corazon', tiles: 'pianotiles', astral: 'clicker' };

async function mostrarLista(sock, jid, prefijo, categoria) {
  const sections = seccionesArcade(categoria);
  if (!sections) return sock.sendMessage(jid, { text: `Categoría no encontrada. Usa ${prefijo}arcade lista.` });
  try {
    return await sendMenu({
      sock, groupJid: jid, sections,
      body: categoria ? '🎮 *Arcade* · Elige un juego para abrirlo.' : '🎮 *Arcade* · Elige una categoría.',
      buttonTitle: categoria ? 'Elegir juego' : 'Ver categorías',
      footer: '!arcade texto · Comandos de todos los juegos',
    });
  } catch (e) {
    console.error('[ARCADE-LISTA]', e.message);
    return sock.sendMessage(jid, { text: textoArcade(prefijo) });
  }
}

module.exports = {
  name: 'juegos',
  aliases: ['arcade'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args }) => {
    const jid = groupJid || msg.key.remoteJid;
    const prefijo = U.getPrefix();
    const pedido = (args[0] || '').toLowerCase();
    if (!pedido) {
      try {
        return await enviarHtml(sock, jid, construirMenu(U.getBotName(), prefijo), {
          titulo: `🎮 Arcade · Si no abre el visor: ${prefijo}arcade lista`,
        });
      } catch (e) {
        console.error('[ARCADE-CATÁLOGO]', e.message);
        return mostrarLista(sock, jid, prefijo);
      }
    }
    if (pedido === 'lista') return mostrarLista(sock, jid, prefijo, args[1]?.toLowerCase());
    if (pedido === 'texto') return sock.sendMessage(jid, { text: textoArcade(prefijo) });
    const clave = JUEGO_ALIAS[pedido] ?? ALIASES[pedido] ?? pedido;

    if (clave === 'angry') {
      await sendArcade(sock, jid, 'angry', { prefix: prefijo });
      return;
    }
    if (clave === 'hidden') {
      const lista = [
        'test - audio con selector de archivo',
        'cap - diagnóstico del visor',
        'cap2 - diagnóstico 2 del visor',
        'scripts - bloques script y audio',
        'musica - reproductor de música (2 métodos)',
        'tam50 / tam150 / tam400 - tarjetas de prueba por tamaño'
      ].join('\n');
      await sock.sendMessage(jid, { text: '🧪 Comandos de prueba de arcade:\n\n' + lista + '\n\nEjemplo: ' + prefijo + 'arcade cap' });
      return;
    }
    if (clave.startsWith('tam')) {
      if (!U.isBotOwner(senderJid, senderPn)) {
        await sock.sendMessage(jid, { text: '🔒 Prueba de tamaño disponible solo para owners.' });
        return;
      }
      const kb = /^tam\d{1,3}$/.test(clave) ? Number(clave.slice(3)) : 0;
      if (kb < 1 || kb > 400) {
        await sock.sendMessage(jid, { text: `Usa ${prefijo}arcade tam50, tam150 o tam400 (límite: 400 KiB).` });
        return;
      }
      await enviarHtml(sock, jid, TEST_TAMANO(kb), { titulo: 'Tamaño ' + kb + ' KB' });
      return;
    }
    if (clave === 'musica') {
      await enviarHtml(sock, jid, TEST_MUSICA, { titulo: 'Test música' });
      return;
    }
    if (clave === 'scripts') {
      await enviarHtml(sock, jid, TEST_SCRIPTS, { titulo: 'Test scripts' });
      return;
    }
    if (clave === 'cap2') {
      await enviarHtml(sock, jid, TEST_CAP2, { titulo: 'Diagnóstico 2' });
      return;
    }
    if (clave === 'cap') {
      await enviarHtml(sock, jid, TEST_CAP, { titulo: 'Diagnóstico' });
      return;
    }
    if (clave === 'test') {
      await enviarHtml(sock, jid, TEST_AUDIO, { titulo: 'Test audio' });
      return;
    }
    if (GAMES[clave]) {
      const html = BATALLA.has(clave) ? conMusica(GAMES[clave].html) : GAMES[clave].html;
      await enviarJuegoPantallaCompleta(sock, jid, { html, pestana: GAMES[clave].tab, titulo: GAMES[clave].name });
      return;
    }
    if (!PACKS[clave]) {
      await sock.sendMessage(jid, { text: 'Juego o pack no encontrado.\n\n' + listText(prefijo) });
      return;
    }

    await sendArcade(sock, jid, clave, { prefix: prefijo });
  }
};
