const sharp = require('sharp');
const U = require('./utils');

const HP_MIN = 3;
const HP_MAX = 5;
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
  esposas: { nombre: '⛓️ Esposas', desc: 'un rival pierde su próximo turno', objetivo: true },
  sierra: { nombre: '🪚 Sierra', desc: 'tu próximo disparo hace 2 de daño' },
  telefono: { nombre: '📱 Teléfono', desc: 'revela un cartucho de la recámara (solo tú lo ves)' },
  inversor: { nombre: '🔄 Inversor', desc: 'invierte el cartucho actual' },
  adrenalina: { nombre: '💉 Adrenalina', desc: 'roba un objeto a un rival y lo usas al instante', objetivo: true, robo: true },
  medicina: { nombre: '💊 Medicina caducada', desc: '50%: +2 ❤️ · 50%: -1 ❤️' },
};
const CLAVES = Object.keys(OBJETOS);

// Detalle para !buckinfo: cómo se escribe en el chat y qué hace exactamente.
const DETALLE = {
  lupa: { uso: 'lupa', detalle: 'Te dice si el cartucho actual es vivo o de fogueo, pero solo lo ves tú. No lo gasta.' },
  cerveza: { uso: 'cerveza', detalle: 'Saca el cartucho actual de la escopeta sin dispararlo. Se hace público de qué tipo era.' },
  cigarro: { uso: 'cigarro', detalle: 'Recuperas 1 corazón, sin pasar del máximo de 3.' },
  esposas: { uso: 'esposas <rival>', detalle: 'Esposas a un rival: cuando le toque el turno, se lo salta una vez. Ej: esposas 2.' },
  sierra: { uso: 'sierra', detalle: 'Tu próximo disparo hace 2 de daño si la cámara tiene bala. Solo dura ese disparo.' },
  telefono: { uso: 'telefono', detalle: 'Te revela un cartucho de la recámara (no el actual), pero solo lo ves tú. Si solo queda uno, te dice ese.' },
  inversor: { uso: 'inversor', detalle: 'Cambia el cartucho actual: si era vivo pasa a fogueo y al revés.' },
  adrenalina: { uso: 'adrenalina <rival> <objeto>', detalle: 'Robas un objeto a un rival y lo usas al instante. No puedes robar objetos que necesitan rival (esposas, adrenalina). Ej: adrenalina 2 sierra.' },
  medicina: { uso: 'medicina', detalle: '50%: recuperas 2 corazones. 50%: pierdes 1. Si llegas a 0, quedas fuera.' },
};

const mencion = jid => '@' + jid.split('@')[0];
const nombreCartucho = c => (c === 'viva' ? '🔴 VIVO' : '🔵 de fogueo');
const normalizar = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// Nombre corto sin emoji ni acentos, ej. "telefono", "medicina".
const nombreBase = k => normalizar(OBJETOS[k].nombre.replace(/^\S+\s/, '')).split(' ')[0];

function buscarClave(ref) {
  const r = normalizar(ref);
  return CLAVES.find(k => k === r || nombreBase(k) === r) || null;
}

// Índice (0-based) del objeto por número (1-based) o por nombre; -1 si no existe.
function resolverObjeto(inv, ref) {
  if (!ref) return -1;
  if (/^\d+$/.test(ref)) {
    const i = Number(ref) - 1;
    return i >= 0 && i < inv.length ? i : -1;
  }
  const r = normalizar(ref);
  return inv.findIndex(k => k === r || nombreBase(k) === r);
}

const listaObjetos = inv => (inv.length
  ? inv.map((k, i) => `${i + 1}. ${OBJETOS[k].nombre} → *${k}* o *usar ${i + 1}*`).join('\n')
  : 'Sin objetos.');

const ejemploUso = k => (OBJETOS[k].robo ? `${k} 1 1` : OBJETOS[k].objetivo ? `${k} 1` : k);

const textoCatalogo = () => CLAVES.map(k => `${OBJETOS[k].nombre} — ${OBJETOS[k].desc}`).join('\n');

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

const escapar = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const recortar = s => (s.length > 14 ? s.slice(0, 13) + '…' : s);

// Dibuja la mesa: jugadores con nombre, corazones y turno, más cartuchos restantes (sin mostrar su orden).
async function renderEstado(game) {
  const W = 800, H = 420;
  const corazon = (x, y, lleno) => `<path transform="translate(${x},${y}) scale(1.2)" d="M10 17 C2 11 2 5 6 4 C8 3.5 10 5 10 7 C10 5 12 3.5 14 4 C18 5 18 11 10 17 Z" fill="${lleno ? '#e53935' : '#333'}"/>`;
  const jugadores = game.jugadores.map((p, i) => {
    const x = 100 + i * 200, y = 130;
    const vivo = game.vivos.includes(p);
    const turno = vivo && game.actual === p;
    const hp = Array.from({ length: game.hpMax }, (_, k) => corazon(x - 36 + k * 26, y + 70, (game.hp[p] || 0) > k)).join('');
    const nombre = escapar(recortar(game.nombres[p] || p.split('@')[0]));
    return `<circle cx="${x}" cy="${y}" r="46" fill="${vivo ? '#444' : '#222'}" stroke="${turno ? '#fdd835' : '#666'}" stroke-width="${turno ? 6 : 2}"/>
      <text x="${x}" y="${y + 12}" font-size="36" font-family="sans-serif" fill="${vivo ? '#fff' : '#777'}" text-anchor="middle">${i + 1}</text>${hp}
      <text x="${x}" y="250" font-size="20" font-family="sans-serif" fill="${vivo ? '#fff' : '#777'}" text-anchor="middle">${nombre}</text>`;
  }).join('');

  const { vivas, blancos } = contarCartuchos(game.cartuchos);
  const paso = Math.min(46, Math.floor(700 / Math.max(1, game.cartuchos.length)));
  const radio = Math.max(6, Math.min(18, paso / 2 - 2));
  // Todos del mismo color: el tipo de cartucho no se ve en la imagen, solo en el texto de cuántos hay.
  const cartuchos = Array.from({ length: game.cartuchos.length }, (_, i) =>
    `<circle cx="${80 + i * paso}" cy="350" r="${radio}" fill="#f5f5f5"/>`).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#1b1b1b"/>
    <text x="20" y="46" font-size="28" font-family="sans-serif" fill="#fff">Ronda ${game.ronda}</text>
    ${jugadores}
    <text x="20" y="318" font-size="20" font-family="sans-serif" fill="#bbb">Cartuchos: ${vivas} vivas · ${blancos} de fogueo</text>
    ${cartuchos}
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// Mensaje dentro del grupo que solo recibe `jid`. Si falla, cae a DM para no perder la información.
async function enviarSoloA(sock, groupJid, jid, texto) {
  try {
    await U.relayPrivadoEnGrupo(sock, groupJid, jid, { extendedTextMessage: { text: texto } });
  } catch (e) {
    console.error('[BUCKSHOT SOLO]', e.message);
    await sock.sendMessage(jid, { text: texto }).catch(() => {});
  }
}

// Interruptor: en modo privado los efectos secretos van por DM; en modo grupo, por relay dentro del grupo.
const modo = U.loadJSON('buckshotModo.json', { privado: true });
const getModoPrivado = () => modo.privado;
function setModoPrivado(valor) {
  modo.privado = valor;
  U.saveJSON('buckshotModo.json', modo);
}

async function enviarSecreto(sock, groupJid, jid, texto) {
  if (modo.privado) return sock.sendMessage(jid, { text: texto }).catch(e => console.error('[BUCKSHOT DM]', e.message));
  return enviarSoloA(sock, groupJid, jid, texto);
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
  if (game.sinTiempo) return;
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
  const inv = game.inv[game.actual];
  const ejemplo = inv.length ? `\n_Ejemplo:_ *${ejemploUso(inv[0])}*` : '';
  return `🎯 *Turno de ${mencion(game.actual)}*\n\n` +
    `*Disparar:* escribe *yo*, el número del rival o @mencionalo\n${lista}\n\n` +
    `🎒 *Tus objetos*\n${listaObjetos(inv)}\n` +
    `*Usar:* escribe el nombre (ej. *sierra*) o *usar N*. Con rival: *esposas 2*, *adrenalina 2 sierra*.${ejemplo}`;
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
      return { privado: `🔍 El cartucho actual es ${nombreCartucho(game.cartuchos[0])}.` };
    case 'cerveza': {
      const c = game.cartuchos.shift();
      return { lineas: [`🍺 ${mencion(actor)} expulsa el cartucho: ${nombreCartucho(c)}.`] };
    }
    case 'cigarro':
      game.hp[actor] = Math.min(game.hpMax, game.hp[actor] + 1);
      return { lineas: [`🚬 ${mencion(actor)} fuma y recupera 1 ❤️ (${game.hp[actor]}/${game.hpMax}).`] };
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
        game.hp[actor] = Math.min(game.hpMax, game.hp[actor] + 2);
        return { lineas: [`💊 ${mencion(actor)} se cura: ${game.hp[actor]}/${game.hpMax} ❤️.`] };
      }
      game.hp[actor]--;
      if (game.hp[actor] <= 0) {
        game.vivos = game.vivos.filter(p => p !== actor);
        return { lineas: [`💊 La medicina estaba caducada. ${mencion(actor)} pierde su último ❤️ y queda fuera.`] };
      }
      return { lineas: [`💊 La medicina estaba caducada: ${mencion(actor)} pierde 1 ❤️ (${game.hp[actor]}/${game.hpMax}).`] };
    default:
      return { lineas: [] };
  }
}

async function createGame(sock, groupJid, creatorJid, config = null, nombre = null, { sinTiempo = false } = {}) {
  if (U.activeGames.has(groupJid)) return { ok: false };
  const game = {
    type: 'buckshot',
    creator: creatorJid,
    players: [creatorJid],
    nombres: { [creatorJid]: nombre },
    config,
    started: false,
    stopped: false,
    turnTimer: null,
    sinTiempo,
  };
  if (!sinTiempo) {
    game.timeout = setTimeout(() => {
      const g = U.activeGames.get(groupJid);
      if (g && g.type === 'buckshot' && !g.started) {
        U.activeGames.delete(groupJid);
        sock.sendMessage(groupJid, { text: '⏱️ Tiempo agotado. Buckshot cancelado.' }).catch(() => {});
      }
    }, TIMEOUT_LOBBY);
  }
  U.activeGames.set(groupJid, game);
  return { ok: true };
}

async function startGame(sock, groupJid, game) {
  game.started = true;
  if (game.timeout) clearTimeout(game.timeout);
  game.jugadores = [...game.players];
  game.vivos = U.shuffle(game.players);
  game.actual = game.vivos[0];
  game.hpMax = HP_MIN + Math.floor(Math.random() * (HP_MAX - HP_MIN + 1));
  game.hp = Object.fromEntries(game.players.map(p => [p, game.hpMax]));
  game.inv = Object.fromEntries(game.players.map(p => [p, []]));
  game.esposado = new Set();
  game.sierra = new Set();
  game.ronda = 0;
  game.cartuchos = [];
  const ronda = reponerCartuchos(game);
  const orden = game.vivos.map((p, i) => `${i + 1}. ${mencion(p)}`).join('\n');

  await enviar(sock, groupJid, game,
    `🔫 *Buckshot iniciado*\n\nCada jugador tiene ${game.hpMax} ❤️.\nOrden de turnos:\n${orden}\n\n📖 *Artilugios*\n${textoCatalogo()}\nDetalle de cada uno: *!buckinfo <nombre>*\n\n${ronda}\n\n${textoTurno(game)}`,
    game.vivos);
  reiniciarTimerTurno(sock, groupJid, game);
}

async function usarObjeto(sock, groupJid, game, msg, ref, args) {
  const actual = game.actual;
  const error = texto => sock.sendMessage(groupJid, { text: texto }, { quoted: msg }).then(() => true);
  const inv = game.inv[actual];
  const n = resolverObjeto(inv, ref);
  if (n < 0) return error(`⚠️ No tienes "${ref}". Mira tus objetos con *items*.`);
  const clave = inv[n];

  const rivales = game.vivos.filter(p => p !== actual);
  const [refRival, refRobado] = args;
  let victima = null;
  if (OBJETOS[clave].objetivo) {
    victima = rivales[Number(refRival) - 1];
    if (!victima) return error(`⚠️ Indica el rival: *${ejemploUso(clave)}* (número de la lista de turno).`);
  }

  let robado = null;
  let mIdx = -1;
  if (clave === 'adrenalina') {
    mIdx = resolverObjeto(game.inv[victima], refRobado);
    if (mIdx < 0) {
      return error(`⚠️ Indica qué robar: *adrenalina ${refRival} N* o *adrenalina ${refRival} nombre*.\nObjetos de ese rival:\n${listaObjetos(game.inv[victima])}`);
    }
    robado = game.inv[victima][mIdx];
    if (OBJETOS[robado].objetivo) return error(`⚠️ No puedes robar *${robado}* (necesita un rival).`);
  }

  inv.splice(n, 1);
  if (robado) game.inv[victima].splice(mIdx, 1);

  const orden = [...game.vivos];
  const lineas = [];
  if (robado) lineas.push(`💉 ${mencion(actual)} roba ${OBJETOS[robado].nombre} a ${mencion(victima)} y lo usa al instante.`);
  const res = aplicar(game, actual, robado || clave, victima);
  lineas.push(...(res.lineas || []));
  if (res.privado) await enviarSecreto(sock, groupJid, actual, res.privado);

  if (game.cartuchos.length === 0) lineas.push(reponerCartuchos(game));

  if (game.vivos.length === 1) {
    const ganador = game.vivos[0];
    await terminar(sock, groupJid, game,
      `${lineas.join('\n')}\n\n🏆 ¡${mencion(ganador)} es el último en pie y gana!`, [actual, ganador]);
    return true;
  }

  let texto = lineas.join('\n');
  if (!game.vivos.includes(actual)) game.actual = buscarSiguiente(game, orden, actual);
  texto += `\n\n${textoTurno(game)}`;
  await enviar(sock, groupJid, game, texto, game.vivos);
  reiniciarTimerTurno(sock, groupJid, game);
  return true;
}

const USO_OBJETO = '⚠️ Escribe el objeto por nombre (ej. *sierra*) o número (*usar 2*). Detalles: *!buckinfo <nombre>*.';

// Traduce @menciones a número de rival (según el orden de la lista de turno).
// El nombre mostrado en la mención puede tener varias palabras: se descartan las que no son objetos ni números.
function aNumerosDeRival(game, senderJid, msg, text) {
  const menc = msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  const rivales = game.vivos.filter(p => p !== game.actual);
  const palabras = normalizar(text).replace(/\s+/g, ' ').split(' ');
  const salida = [];
  let k = 0;
  let enMencion = false;
  for (const tok of palabras) {
    if (tok.startsWith('@')) {
      enMencion = true;
      const jid = menc[k++];
      const idx = jid ? rivales.findIndex(p => p.split('@')[0] === jid.split('@')[0]) : -1;
      salida.push(idx >= 0 ? String(idx + 1) : tok);
      continue;
    }
    const esPalabraUtil = /^\d+$/.test(tok) || tok === 'yo' || tok === 'usar' || buscarClave(tok) !== null;
    if (enMencion && !esPalabraUtil) continue;
    enMencion = false;
    salida.push(tok);
  }
  return salida.join(' ');
}

async function handleTurn(sock, groupJid, senderJid, msg, text) {
  const game = U.activeGames.get(groupJid);
  if (!game || game.type !== 'buckshot' || !game.started || game.stopped) return false;
  const t = aNumerosDeRival(game, senderJid, msg, text);

  if (t === 'items') {
    if (!game.jugadores.includes(senderJid)) return false;
    await enviarSecreto(sock, groupJid, senderJid, `🎒 *Tus objetos*\n${listaObjetos(game.inv[senderJid] || [])}\n\nEn tu turno úsalos con su nombre o *usar N*.`);
    return true;
  }

  const tokens = t.split(' ');
  const conUsar = tokens[0] === 'usar';
  const ref = conUsar ? tokens[1] : tokens[0];
  const resto = conUsar ? tokens.slice(2) : tokens.slice(1);
  const esItem = conUsar
    || (!!ref && !/^\d+$/.test(ref) && ref !== 'yo' && !!game.inv[senderJid] && resolverObjeto(game.inv[senderJid], ref) >= 0);

  if (esItem) {
    if (senderJid !== game.actual) return false;
    if (!ref) {
      await sock.sendMessage(groupJid, { text: USO_OBJETO }, { quoted: msg });
      return true;
    }
    return usarObjeto(sock, groupJid, game, msg, ref, resto);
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

module.exports = {
  createGame, startGame, handleTurn, stopGame, buscarClave, getModoPrivado, setModoPrivado,
  OBJETOS, DETALLE, MIN_JUGADORES, MAX_JUGADORES, MAX_CARTUCHOS,
};
