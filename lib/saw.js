const U = require('./utils');

const VIDAS = 3;
const RONDAS = 5;
const TIMEOUT_TURNO = 3 * 60 * 1000;

// Puertas: textos cortos y ambiguos. Cada ronda se eligen dos al azar.
const PUERTAS = [
  'Un espejo que refleja una habitación vacía, pero tu reflejo sonríe',
  'Una habitación con velas encendidas y una silla que todavía está caliente',
  'Un pasillo que se alarga cada vez que parpadeas',
  'Una caja de música que suena sin que nadie la toque',
  'Una puerta marcada con tu nombre escrito a mano',
  'Un sótano con un reloj que cuenta hacia atrás desde 60',
  'Un teléfono que suena y, al contestar, se oye tu propia voz',
  'Una bañera llena de agua que aún tiene la marca de unos pies',
  'Un armario abierto con un abrigo que alguien se acaba de quitar',
  'Una escalera que baja más de lo que debería',
  'Un cuarto de juegos con muñecas sentadas en círculo',
  'Una ventana que da a la misma calle, pero de noche',
  'Un cuadro donde la figura de la esquina ha cambiado de postura',
  'Una cocina con la mesa puesta para dos, y un plato sin tocar',
  'Un jardín lleno de flores blancas que nunca se marchitan',
  'Un ascensor que sube sin botones y se detiene en tu piso',
  'Un cuarto con la luz encendida y la puerta cerrada por dentro',
  'Un bosque de estatuas que, a tu espalda, se mueven un poco',
];

// Reglas de trampa: cada una decide qué puerta (índice 0 o 1) es la trampa, o null si no aplica.
const REGLAS = [
  { pista: 'La trampa es la puerta con más palabras.', trampa: (p) => (p[0].split(' ').length > p[1].split(' ').length ? 0 : 1) },
  { pista: 'La trampa es la que tiene una vocal inicial.', trampa: (p) => (/^[aeiouáéíóú]/i.test(p[0]) && !/^[aeiouáéíóú]/i.test(p[1]) ? 0 : /^[aeiouáéíóú]/i.test(p[1]) && !/^[aeiouáéíóú]/i.test(p[0]) ? 1 : null) },
  { pista: 'La trampa es la que menciona algo que se mueve.', trampa: (p) => (/mueve|camina|sube|baja|suena|parpade/i.test(p[0]) ? 0 : /mueve|camina|sube|baja|suena|parpade/i.test(p[1]) ? 1 : null) },
  { pista: 'La trampa es la puerta de la derecha.', trampa: () => 1 },
  { pista: 'Ninguna es trampa en esta ronda… o las dos lo son.', trampa: () => null },
  { pista: 'La trampa es la puerta que nadie elegiría.', trampa: (p) => (p[0].length > p[1].length ? 0 : 1) },
];

const RETOS = [
  'manda un audio susurrando "te estoy mirando"',
  'cambia tu foto de perfil por una sombra durante una hora',
  'escribe un párrafo de terror y envíalo al grupo',
  'deja que el grupo elija tu próximo estado de WhatsApp',
  'manda una foto de tu lugar más oscuro de casa',
];

const aleatorio = (n) => Math.floor(Math.random() * n);

function elegirRonda() {
  const [a, b] = [aleatorio(PUERTAS.length), aleatorio(PUERTAS.length - 1)];
  const puertas = [PUERTAS[a], PUERTAS[b >= a ? b + 1 : b]];
  const regla = REGLAS[aleatorio(REGLAS.length)];
  let trampa = regla.trampa(puertas);
  // Si la regla no decide, la trampa cae al azar
  if (trampa === null) trampa = aleatorio(2);
  // Ocasionalmente la trampa hace más daño
  const daño = Math.random() < 0.25 ? 2 : 1;
  return { puertas, trampa, daño, pista: regla.pista };
}

function textoRonda(juego) {
  const r = juego.ronda;
  return `🕯️ *Ronda ${juego.numero}/${RONDAS}*\n${r.pista}\n\n1️⃣ ${r.puertas[0]}\n2️⃣ ${r.puertas[1]}\n\n@${U.userNum(juego.turno)}, elige una puerta escribiendo *1* o *2*.`;
}

function armarTimeout(sock, groupJid, juego) {
  if (juego.timeout) clearTimeout(juego.timeout);
  juego.timeout = setTimeout(() => {
    if (U.activeGames.get(groupJid) !== juego) return;
    U.activeGames.delete(groupJid);
    sock.sendMessage(groupJid, { text: '⏱️ La partida terminó por inactividad.' }).catch(() => {});
  }, TIMEOUT_TURNO);
}

function crear(groupJid, creadorJid) {
  if (U.activeGames.has(groupJid)) return { ok: false };
  U.activeGames.set(groupJid, {
    type: 'saw', creator: creadorJid, players: [creadorJid], started: false,
    vidas: {}, numero: 0, ronda: null, turno: null, timeout: null,
  });
  return { ok: true };
}

function unirse(groupJid, jid) {
  const g = U.activeGames.get(groupJid);
  if (!g || g.type !== 'saw' || g.started) return { ok: false, motivo: 'cerrada' };
  if (g.players.some(p => U.userNum(p) === U.userNum(jid))) return { ok: false, motivo: 'dentro' };
  if (g.players.length >= 2) return { ok: false, motivo: 'llena' };
  g.players.push(jid);
  return { ok: true };
}

function iniciar(sock, groupJid) {
  const g = U.activeGames.get(groupJid);
  g.started = true;
  for (const p of g.players) g.vidas[p] = VIDAS;
  g.turno = g.players[aleatorio(2)];
  siguienteRonda(sock, groupJid, g);
}

function siguienteRonda(sock, groupJid, g) {
  g.numero += 1;
  g.ronda = elegirRonda();
  if (g.numero > 1) g.turno = g.players.find(p => p !== g.turno);
  sock.sendMessage(groupJid, { text: textoRonda(g), mentions: [g.turno] }).catch(() => {});
  armarTimeout(sock, groupJid, g);
}

function terminar(sock, groupJid, g) {
  if (g.timeout) clearTimeout(g.timeout);
  U.activeGames.delete(groupJid);
  const [a, b] = g.players;
  const va = g.vidas[a];
  const vb = g.vidas[b];
  let texto;
  if (va === vb) {
    texto = `⚰️ Empate: los dos han sobrevivido con ${va} vidas. Nadie gana, pero ambos reciben un reto.`;
  } else {
    const ganador = va > vb ? a : b;
    const perdedor = va > vb ? b : a;
    texto = `🏆 @${U.userNum(ganador)} sobrevive con ${g.vidas[ganador]} vidas.\n💀 @${U.userNum(perdedor)} pierde y recibe un reto.`;
  }
  const reto = RETOS[aleatorio(RETOS.length)];
  const perdedores = va === vb ? g.players : [va > vb ? b : a];
  texto += `\n\nReto: ${reto}.`;
  sock.sendMessage(groupJid, { text: texto, mentions: g.players.map(p => p) }).catch(() => {});
  return perdedores;
}

// Si el mensaje es 1 o 2 del jugador en turno, resuelve la ronda
async function handleChoice(sock, groupJid, senderJid, msg, text) {
  const g = U.activeGames.get(groupJid);
  if (!g || g.type !== 'saw' || !g.started) return false;
  const t = (text || '').trim();
  if (t !== '1' && t !== '2') return false;
  if (U.userNum(senderJid) !== U.userNum(g.turno)) return false;

  const r = g.ronda;
  const eligio = t === '1' ? 0 : 1;
  const trampa = eligio === r.trampa;
  if (trampa) {
    g.vidas[g.turno] = Math.max(0, g.vidas[g.turno] - r.daño);
    await sock.sendMessage(groupJid, {
      text: `💥 Era la trampa. @${U.userNum(g.turno)} pierde ${r.daño} vida${r.daño > 1 ? 's' : ''} (le quedan ${g.vidas[g.turno]}).`,
      mentions: [g.turno],
    }, { quoted: msg });
  } else {
    await sock.sendMessage(groupJid, {
      text: `🕊️ Esa puerta estaba bien. @${U.userNum(g.turno)} sigue con ${g.vidas[g.turno]} vidas.`,
      mentions: [g.turno],
    }, { quoted: msg });
  }

  const vivos = g.players.filter(p => g.vidas[p] > 0);
  if (vivos.length < 2 || g.numero >= RONDAS) {
    terminar(sock, groupJid, g);
  } else {
    siguienteRonda(sock, groupJid, g);
  }
  return true;
}

function detener(groupJid) {
  const g = U.activeGames.get(groupJid);
  if (g?.timeout) clearTimeout(g.timeout);
  U.activeGames.delete(groupJid);
}

module.exports = { crear, unirse, iniciar, handleChoice, detener, VIDAS, RONDAS };
