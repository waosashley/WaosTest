const sharp = require('sharp');
const U = require('./utils');

const HP_INICIAL = 3;
const MIN_JUGADORES = 2;
const MAX_JUGADORES = 4;
const MAX_CARTUCHOS = 12;
const MAX_OBJETOS = 8;
const TIMEOUT_LOBBY = 120000;
const TIMEOUT_TURNO = 180000;

const OBJETOS = {
  lupa: { nombre: '🔍 Lupa', desc: 'revela el cartucho actual (solo tú lo ves)' },
  cerveza: { nombre: '🍺 Cerveza', desc: 'expulsa el cartucho actual' },
  cigarro: { nombre: '🚬 Cigarro', desc: 'recuperas 1 ❤️' },
  esposas: { nombre: '⛓️ Esposas', desc: 'el rival pierde su próximo turno (usar N R)', objetivo: true },
  sierra: { nombre: '🪚 Sierra', desc: 'tu próximo disparo hace 2 de daño' },
  telefono: { nombre: '📱 Teléfono', desc: 'revela un cartucho al azar (solo tú lo ves)' },
  inversor: { nombre: '🔄 Inversor', desc: 'invierte el cartucho actual' },
  adrenalina: { nombre: '💉 Adrenalina', desc: 'roba un objeto a un rival y lo usa (usar N R M)', objetivo: true, robo: true },
  medicina: { nombre: '💊 Medicina caducada', desc: '50%: +2 ❤️ · 50%: -1 ❤️' },
};
const CLAVES = Object.keys(OBJETOS);

const mencion = jid => '@' + jid.split('@')[0];
const nombreCartucho = c => (c === 'viva' ? '🔴 VIVO' : '🔵 de fogueo');

function nuevosCartuchos(config) {
  if (config) return U.shuffle([...Array(config.reales).fill('viva'), ...Array(config.fogueo).fill('blanco')]);
  const total = 2 + Math.floor(Math.random() * 5);            // 2 a 6 cartuchos
  const vivos = 1 + Math.floor(Math.random() * (total - 1));  // al menos 1 viva y 1 de fogueo
  return U.shuffle([...Array(vivos).fill('viva'), ...Array(total - vivos).fill('blanco')]);
}

function contarCartuchos(cartuchos) {
  const vivas = cartuchos.filter(c => c === 'viva').length;
  return { vivas, blancos: cartuchos.length - vivas };
}

function repartirObjetos(game) {
  for (const p of game.vivos) {
    const n = 1 + Math.floor(Math.random() * 4);
    const inv = game.inv[p];
    for (let i = 0; i < n && inv.length < MAX_OBJETOS; i++) {
      inv.push(CLAVES[Math.floor(Math.random() * CLAVES.length)]);
    }
  }
}

function reponerCartuchos(game) {
  game.ronda++;
  game.cartuchos = nuevosCartuchos(game.config);
  repartirObjetos(game);
  const { vivas, blancos } = contarCartuchos(game.cartuchos);
  return `🔄 *Ronda ${game.ronda}*: la escopeta se carga con ${vivas} vivas y ${blancos} de fogueo.\nCada jugador recibe objetos (escribe *items* para verlos en privado).`;
}

// Dibuja la mesa: jugadores con corazones, turno y cartuchos restantes (sin mostrar su orden).
async function renderEstado(game) {
  const W = 800, H = 420;
  const corazon = (x, y, lleno) => `<path transform="translate(${x},${y}) scale(1.2)" d="M10 17 C2 11 2 5 6 4 C8 3.5 10 5 10 7 C10 5 12 3.5 14 4 C18 5 18 11 10 17 Z" fill="${lleno ? '#e53935' : '#333'}"/>`;
  const jugadores = game.jugadores.map((p, i) => {
    const x = 100 + i * 200, y = 130;
    const vivo = game.vivos.includes(p);
    const turno = vivo && game.actual === p;
    const hp = Array.from({ length: HP_INICIAL }, (_, k) => corazon(x - 36 + k * 26, y + 70, (game.hp[p] || 0) > k)).join('');
    return `<circle cx="${x}" cy="${y}" r="46" fill="${vivo ? '#444' : '#222'}" stroke="${turno ? '#fdd835' : '#666'}" stroke-width="${turno ? 6 : 2}"/>
      <text x="${x}" y="${y + 12}" font-size="36" font-family="sans-serif" fill="${vivo ? '#fff' : '#777'}" text-anchor="middle">${i + 1}</text>${hp}`;
  }).join('');

  const { vivas, blancos } = contarCartuchos(game.cartuchos);
  const paso = Math.min(46, Math.floor(700 / Math.max(1, game.cartuchos.length)));
  const radio = Math.max(6, Math.min(18, paso / 2 - 2));
  // Los vivos van primero: así no se filtra el orden real de los cartuchos.
  const cartuchos = [
    ...Array(vivas).fill('#e53935'),
    ...Array(blancos).fill('#1e88e5'),
  ].map((color, i) => `<circle cx="${80 + i * paso}" cy="330" r="${radio}" fill="${color}"/>`).join('');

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
  const menciones = [...new Set(mentions)];
  try {
    const imagen = await renderEstado(game);
    return await sock.sendMessage(groupJid, { image: imagen, caption: texto, mentions: menciones });
  } catch (e) {
    console.error('[BUCKSHOT IMG]', e.message);
    return sock.sendMessage(groupJid, { text: texto, mentions: menciones });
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
  const rivales = game.vivos.filter(p => p !== game.actual);
  const lista = rivales.map((p, i) => `${i + 1}. ${mencion(p)}`).join('\n');
  return `Turno de ${mencion(game.actual)}.\nEscribe *yo* o el número del rival para disparar.\nObjetos: *usar N* (esposas: *usar N R*, adrenalina: *usar N R M*).\n${lista}`;
}

// Siguiente jugador vivo después de `actual` según el orden original; salta a los esposados.
function buscarSiguiente(game, orden, actual) {
  const pos = orden.indexOf(actual);
  for (let k = 1; k <= orden.length; k++) {
    const cand = orden[(pos + k) % orden.length];
    if (!game.vivos.includes(cand)) continue;
    if (game.esposado.has(cand)) { game.esposado.delete(cand); continue; }
    return cand;
  }
  return actual;
}

async function terminar(sock, groupJid, game, texto, mentions = []) {
  if (game.turnTimer) clearTimeout(game.turnTimer);
  U.activeGames.delete(groupJid);
  await enviar(sock, groupJid, game, texto, mentions);
}

// Efecto de un objeto. Devuelve líneas públicas y, opcionalmente, un mensaje privado para el actor.
function aplicar(game, actor, clave, victima) {
  switch (clave) {
    case 'lupa':
      return { lineas: [], privado: `🔍 El cartucho actual es ${nombreCartucho(game.cartuchos[0])}.` };
    case 'cerveza': {
      const c = game.cartuchos.shift();
      return { lineas: [`🍺 ${mencion(actor)} expulsa el cartucho: ${nombreCartucho(c)}.`] };
    }
    case 'cigarro':
      game.hp[actor] = Math.min(HP_INICIAL, game.hp[actor] + 1);
      return { lineas: [`🚬 ${mencion(actor)} fuma y recupera 1 ❤️ (${game.hp[actor]}/${HP_INICIAL}).`] };
    case 'esposas':
      game.esposado.add(victima);
      return { lineas: [`⛓️ ${mencion(actor)} esposa a ${mencion(victima)}: pierde su próximo turno.`] };
    case 'sierra':
      game.sierra.add(actor);
      return { lineas: [`🪚 ${mencion(actor)} afila la sierra: su próximo disparo hace 2 de daño.`] };
    case 'telefono': {
      const n = game.cartuchos.length;
      if (n === 1) return { privado: `📱 Solo queda 1 cartucho: es ${nombreCartucho(game.cartuchos[0])}.` };
      const k = 2 + Math.floor(Math.random() * (n - 1));
      return { privado: `📱 El cartucho número ${k} (contando el actual como 1) es ${nombreCartucho(game.cartuchos[k - 1])}.` };
    }
    case 'inversor':
      game.cartuchos[0] = game.cartuchos[0] === 'viva' ? 'blanco' : 'viva';
      return { lineas: [`🔄 ${mencion(actor)} invierte el cartucho actual.`] };
    case 'medicina':
      if (Math.random() < 0.5) {
        game.hp[actor] = Math.min(HP_INICIAL, game.hp[actor] + 2);
        return { lineas: [`💊 ${mencion(actor)} se cura: ${game.hp[actor]}/${HP_INICIAL} ❤️.`] };
      }
      game.hp[actor]--;
      if (game.hp[actor] <= 0) {
        game.vivos = game.vivos.filter(p => p !== actor);
        return { lineas: [`💊 La medicina estaba caducada. ${mencion(actor)} pierde su último ❤️ y queda fuera.`] };
      }
      return { lineas: [`💊 La medicina estaba caducada: ${mencion(actor)} pierde 1 ❤️ (${game.hp[actor]}/${HP_INICIAL}).`] };
    default:
      return { lineas: [] };
  }
}

async function createGame(sock, groupJid, creatorJid, config = null) {
  if (U.activeGames.has(groupJid)) return { ok: false };
  const game = {
    type: 'buckshot',
    creator: creatorJid,
    players: [creatorJid],
    config,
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
  game.actual = game.vivos[0];
  game.hp = Object.fromEntries(game.players.map(p => [p, HP_INICIAL]));
  game.inv = Object.fromEntries(game.players.map(p => [p, []]));
  game.esposado = new Set();
  game.sierra = new Set();
  game.ronda = 0;
  game.cartuchos = [];
  const ronda = reponerCartuchos(game);
  const orden = game.vivos.map((p, i) => `${i + 1}. ${mencion(p)}`).join('\n');

  await enviar(sock, groupJid, game,
    `🔫 *Buckshot iniciado*\n\nCada jugador tiene ${HP_INICIAL} ❤️.\nOrden de turnos:\n${orden}\n\n${ronda}\n\n${textoTurno(game)}`,
    game.vivos);
  reiniciarTimerTurno(sock, groupJid, game);
}

async function usarObjeto(sock, groupJid, game, senderJid, msg, partes) {
  const actual = game.actual;
  const error = texto => sock.sendMessage(groupJid, { text: texto }, { quoted: msg }).then(() => true);
  const inv = game.inv[actual];
  const [n, r, m] = partes;
  const clave = inv[n - 1];
  if (!clave) return error(`⚠️ No tienes un objeto ${n}. Mira tus objetos con *items*.`);

  const rivales = game.vivos.filter(p => p !== actual);
  let victima = null;
  if (OBJETOS[clave].objetivo) {
    victima = rivales[(r || 0) - 1];
    if (!victima) return error(`⚠️ Usa *usar ${n} R* con el número del rival (ejemplo: usar ${n} 1).`);
  }

  let robado = null;
  if (clave === 'adrenalina') {
    robado = game.inv[victima][(m || 0) - 1];
    if (!robado) return error(`⚠️ ${mencion(victima)} no tiene un objeto ${m}. Usa *usar ${n} ${r} M*.`);
    if (robado === 'adrenalina') return error('⚠️ No puedes robar otra adrenalina.');
    game.inv[victima].splice(m - 1, 1);
  }
  inv.splice(n - 1, 1);

  const orden = [...game.vivos];
  const lineas = [];
  let privado = null;
  if (clave === 'adrenalina') {
    lineas.push(`💉 ${mencion(actual)} roba ${OBJETOS[robado].nombre} a ${mencion(victima)} y lo usa al instante.`);
    const res = aplicar(game, actual, robado, victima);
    lineas.push(...(res.lineas || []));
    privado = res.privado || null;
  } else {
    const res = aplicar(game, actual, clave, victima);
    lineas.push(...(res.lineas || []));
    privado = res.privado || null;
  }

  if (privado) await sock.sendMessage(senderJid, { text: privado }).catch(() => {});

  if (game.cartuchos.length === 0) lineas.push(reponerCartuchos(game));

  if (game.vivos.length === 1) {
    const ganador = game.vivos[0];
    await terminar(sock, groupJid, game,
      `${lineas.join('\n')}\n\n🏆 ¡${mencion(ganador)} es el último en pie y gana!`, [actual, ganador]);
    return true;
  }

  let texto = lineas.join('\n');
  if (!game.vivos.includes(actual)) {
    game.actual = buscarSiguiente(game, orden, actual);
    texto += `\n\n${textoTurno(game)}`;
  }
  await enviar(sock, groupJid, game, texto, game.vivos);
  reiniciarTimerTurno(sock, groupJid, game);
  return true;
}

async function handleTurn(sock, groupJid, senderJid, msg, text) {
  const game = U.activeGames.get(groupJid);
  if (!game || game.type !== 'buckshot' || !game.started || game.stopped) return false;
  const t = text.trim().toLowerCase();

  if (t === 'items') {
    if (!game.jugadores.includes(senderJid)) return false;
    const inv = game.inv[senderJid] || [];
    const lista = inv.length
      ? inv.map((k, i) => `${i + 1}. ${OBJETOS[k].nombre} — ${OBJETOS[k].desc}`).join('\n')
      : 'No tienes objetos.';
    await sock.sendMessage(senderJid, { text: `🎒 *Tus objetos*\n${lista}\n\nEn tu turno usa *usar <número>*.` }).catch(() => {});
    return true;
  }

  const uso = t.match(/^usar\s+(\d+)(?:\s+(\d+))?(?:\s+(\d+))?$/);
  if (uso) {
    if (senderJid !== game.actual) return false;
    return usarObjeto(sock, groupJid, game, senderJid, msg, uso.slice(1).map(x => (x ? Number(x) : 0)));
  }

  if (t !== 'yo' && !/^[1-9]$/.test(t)) return false;
  const actual = game.actual;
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

  const orden = [...game.vivos];
  const cartucho = game.cartuchos.shift();
  const self = objetivo === actual;
  const fuerza = game.sierra.has(actual) ? 2 : 1;
  game.sierra.delete(actual);
  let texto;
  let eliminado = null;

  if (cartucho === 'viva') {
    game.hp[objetivo] -= fuerza;
    texto = `💥 *¡BANG!*\n${mencion(actual)} dispara a ${self ? 'sí mismo' : mencion(objetivo)} y la cámara tenía bala. Pierde ${fuerza} ❤️.`;
    if (game.hp[objetivo] <= 0) {
      eliminado = objetivo;
      texto += `\n☠️ ${mencion(objetivo)} queda fuera.`;
    }
  } else {
    texto = `🔘 *Click...*\n${mencion(actual)} dispara a ${self ? 'sí mismo' : mencion(objetivo)}: era de fogueo.`;
  }

  game.vivos = orden.filter(p => p !== eliminado);
  if (game.vivos.length === 1) {
    const ganador = game.vivos[0];
    await terminar(sock, groupJid, game,
      `${texto}\n\n🏆 ¡${mencion(ganador)} es el último en pie y gana!`, [actual, objetivo, ganador]);
    return true;
  }

  const repiteTurno = cartucho === 'blanco' && self;
  game.actual = repiteTurno ? actual : buscarSiguiente(game, orden, actual);

  if (game.cartuchos.length === 0) {
    texto += `\n\n${reponerCartuchos(game)}`;
  } else {
    const { vivas, blancos } = contarCartuchos(game.cartuchos);
    texto += `\n\nQuedan ${vivas} vivas y ${blancos} de fogueo.`;
  }
  if (repiteTurno) texto += `\n\n🔁 ${mencion(actual)} repite turno.`;
  texto += `\n\n${textoTurno(game)}`;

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

module.exports = { createGame, startGame, handleTurn, stopGame, MIN_JUGADORES, MAX_JUGADORES, MAX_CARTUCHOS };
