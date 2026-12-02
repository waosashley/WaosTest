const sharp = require('sharp');
const U = require('./utils');

const HP_INICIAL = 3;
const MIN_JUGADORES = 2;
const MAX_JUGADORES = 4;
const TIMEOUT_LOBBY = 120000;
const TIMEOUT_TURNO = 180000;

const mencion = jid => '@' + jid.split('@')[0];

function nuevosCartuchos() {
  const total = 2 + Math.floor(Math.random() * 5);            // 2 a 6 cartuchos
  const vivos = 1 + Math.floor(Math.random() * (total - 1));  // al menos 1 viva y 1 de fogueo
  return U.shuffle([...Array(vivos).fill('viva'), ...Array(total - vivos).fill('blanco')]);
}

function contarCartuchos(cartuchos) {
  const vivas = cartuchos.filter(c => c === 'viva').length;
  return { vivas, blancos: cartuchos.length - vivas };
}

// Dibuja la mesa: jugadores con corazones y cartuchos restantes (sin mostrar su orden).
async function renderEstado(game) {
  const W = 800, H = 420;
  const corazon = (x, y, lleno) => `<path transform="translate(${x},${y}) scale(1.2)" d="M10 17 C2 11 2 5 6 4 C8 3.5 10 5 10 7 C10 5 12 3.5 14 4 C18 5 18 11 10 17 Z" fill="${lleno ? '#e53935' : '#333'}"/>`;
  const jugadores = game.jugadores.map((p, i) => {
    const x = 100 + i * 200, y = 130;
    const vivo = game.vivos.includes(p);
    const turno = vivo && game.vivos[game.turno] === p;
    const hp = Array.from({ length: HP_INICIAL }, (_, k) => corazon(x - 36 + k * 26, y + 70, (game.hp[p] || 0) > k)).join('');
    return `<circle cx="${x}" cy="${y}" r="46" fill="${vivo ? '#444' : '#222'}" stroke="${turno ? '#fdd835' : '#666'}" stroke-width="${turno ? 6 : 2}"/>
      <text x="${x}" y="${y + 12}" font-size="36" font-family="sans-serif" fill="${vivo ? '#fff' : '#777'}" text-anchor="middle">${i + 1}</text>${hp}`;
  }).join('');

  const { vivas, blancos } = contarCartuchos(game.cartuchos);
  const cartuchos = [
    ...Array(vivas).fill('#e53935'),
    ...Array(blancos).fill('#1e88e5'),
  ].map((color, i) => `<circle cx="${80 + i * 46}" cy="330" r="18" fill="${color}"/>`).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#1b1b1b"/>
    <text x="20" y="46" font-size="28" font-family="sans-serif" fill="#fff">Ronda ${game.ronda}</text>
    ${jugadores}
    <text x="20" y="290" font-size="20" font-family="sans-serif" fill="#bbb">Cartuchos: ${vivas} vivas · ${blancos} de fogueo</text>
    ${cartuchos}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function enviar(sock, groupJid, game, texto, mentions = []) {
  try {
    const imagen = await renderEstado(game);
    return await sock.sendMessage(groupJid, { image: imagen, caption: texto, mentions });
  } catch (e) {
    console.error('[BUCKSHOT IMG]', e.message);
    return sock.sendMessage(groupJid, { text: texto, mentions });
  }
}

function reiniciarTimerTurno(sock, groupJid, game) {
  if (game.turnTimer) clearTimeout(game.turnTimer);
  game.turnTimer = setTimeout(() => {
    if (U.activeGames.get(groupJid) !== game) return;
    U.activeGames.delete(groupJid);
    sock.sendMessage(groupJid, { text: '⏱️ Buckshot cancelado por inactividad.' }).catch(() => {});
  }, TIMEOUT_TURNO);
}

function textoTurno(game) {
  const actual = game.vivos[game.turno];
  const rivales = game.vivos.filter(p => p !== actual);
  const lista = rivales.map((p, i) => `${i + 1}. ${mencion(p)}`).join('\n');
  return `Turno de ${mencion(actual)}.\nEscribe *yo* para dispararte o el número del rival:\n${lista}`;
}

async function createGame(sock, groupJid, creatorJid) {
  if (U.activeGames.has(groupJid)) return { ok: false };
  const game = {
    type: 'buckshot',
    creator: creatorJid,
    players: [creatorJid],
    started: false,
    stopped: false,
    turnTimer: null,
  };
  game.timeout = setTimeout(() => {
    const g = U.activeGames.get(groupJid);
    if (g && g.type === 'buckshot' && !g.started) {
      U.activeGames.delete(groupJid);
      sock.sendMessage(groupJid, { text: '⏱️ Tiempo agotado. Buckshot cancelado.' }).catch(() => {});
    }
  }, TIMEOUT_LOBBY);
  U.activeGames.set(groupJid, game);
  return { ok: true };
}

async function startGame(sock, groupJid, game) {
  game.started = true;
  if (game.timeout) clearTimeout(game.timeout);
  game.jugadores = [...game.players];
  game.vivos = U.shuffle(game.players);
  game.hp = Object.fromEntries(game.players.map(p => [p, HP_INICIAL]));
  game.turno = 0;
  game.ronda = 1;
  game.cartuchos = nuevosCartuchos();
  const { vivas, blancos } = contarCartuchos(game.cartuchos);
  const orden = game.vivos.map((p, i) => `${i + 1}. ${mencion(p)}`).join('\n');

  await enviar(sock, groupJid, game,
    `🔫 *Buckshot iniciado*\n\nCada jugador tiene ${HP_INICIAL} ❤️.\nOrden de turnos:\n${orden}\n\nRonda 1: ${vivas} vivas y ${blancos} de fogueo (no se sabe el orden).\n\n${textoTurno(game)}`,
    game.vivos);
  reiniciarTimerTurno(sock, groupJid, game);
}

async function terminar(sock, groupJid, game, texto, mentions = []) {
  if (game.turnTimer) clearTimeout(game.turnTimer);
  U.activeGames.delete(groupJid);
  await enviar(sock, groupJid, game, texto, mentions);
}

async function handleTurn(sock, groupJid, senderJid, msg, text) {
  const game = U.activeGames.get(groupJid);
  if (!game || game.type !== 'buckshot' || !game.started || game.stopped) return false;
  const t = text.trim().toLowerCase();
  if (t !== 'yo' && !/^[1-9]$/.test(t)) return false;

  const actual = game.vivos[game.turno];
  if (senderJid !== actual) return false;

  const rivales = game.vivos.filter(p => p !== actual);
  let objetivo = actual;
  if (t !== 'yo') {
    objetivo = rivales[parseInt(t, 10) - 1];
    if (!objetivo) {
      await sock.sendMessage(groupJid, { text: `⚠️ No hay un rival ${t}. Elige *yo* o un número de la lista.` }, { quoted: msg });
      return true;
    }
  }

  const cartucho = game.cartuchos.shift();
  const esSelf = objetivo === actual;
  let texto;
  let eliminado = null;

  if (cartucho === 'viva') {
    game.hp[objetivo]--;
    texto = `💥 *¡BANG!*\n${mencion(actual)} dispara a ${esSelf ? 'sí mismo' : mencion(objetivo)} y la cámara tenía bala. Pierde 1 ❤️.`;
    if (game.hp[objetivo] <= 0) {
      eliminado = objetivo;
      texto += `\n☠️ ${mencion(objetivo)} queda fuera.`;
    }
  } else {
    texto = `🔘 *Click...*\n${mencion(actual)} dispara a ${esSelf ? 'sí mismo' : mencion(objetivo)}: era de fogueo.`;
  }

  const orden = game.vivos;
  const pos = orden.indexOf(actual);
  game.vivos = orden.filter(p => p !== eliminado);

  if (game.vivos.length === 1) {
    const ganador = game.vivos[0];
    await terminar(sock, groupJid, game,
      `${texto}\n\n🏆 ¡${mencion(ganador)} es el último en pie y gana!`, [actual, objetivo, ganador]);
    return true;
  }

  const repiteTurno = cartucho === 'blanco' && esSelf;
  let siguiente = actual;
  if (!repiteTurno) {
    for (let k = 1; k <= orden.length; k++) {
      const cand = orden[(pos + k) % orden.length];
      if (game.vivos.includes(cand)) { siguiente = cand; break; }
    }
  }
  game.turno = game.vivos.indexOf(siguiente);

  if (game.cartuchos.length === 0) {
    game.ronda++;
    game.cartuchos = nuevosCartuchos();
    const { vivas, blancos } = contarCartuchos(game.cartuchos);
    texto += `\n\n🔄 *Ronda ${game.ronda}*: se recarga la escopeta con ${vivas} vivas y ${blancos} de fogueo.`;
  } else {
    const { vivas, blancos } = contarCartuchos(game.cartuchos);
    texto += `\n\nQuedan ${vivas} vivas y ${blancos} de fogueo.`;
  }

  texto += repiteTurno ? `\n\n🔁 ${mencion(actual)} repite turno.\n\n${textoTurno(game)}` : `\n\n${textoTurno(game)}`;
  await enviar(sock, groupJid, game, texto, [actual, objetivo, ...game.vivos]);
  reiniciarTimerTurno(sock, groupJid, game);
  return true;
}

async function stopGame(sock, groupJid) {
  const game = U.activeGames.get(groupJid);
  if (!game || game.type !== 'buckshot') return false;
  game.stopped = true;
  if (game.timeout) clearTimeout(game.timeout);
  if (game.turnTimer) clearTimeout(game.turnTimer);
  U.activeGames.delete(groupJid);
  return true;
}

module.exports = { createGame, startGame, handleTurn, stopGame, MIN_JUGADORES, MAX_JUGADORES };
