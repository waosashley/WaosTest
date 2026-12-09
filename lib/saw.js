const U = require('./utils');

const VIDAS = 3;
const RONDAS = 5;
const TIMEOUT_TURNO = 3 * 60 * 1000;

// Detalle visible de cada puerta
const DETALLES = [
  'roja con un moño', 'verde con olor a sopa', 'con un cartel que dice "NO ABRIR"', 'azul y con un ruido de cumbia',
  'de madera con una calcomanía de la Virgen', 'negra y tibia al tacto', 'con un sticker de Shakira', 'que huele a café quemado',
  'con un letrero de "se renta"', 'pintada de morado con una mano dibujada', 'que tiene un timbre que suena solo', 'dorada y ligeramente pegajosa',
];

// Eventos al abrir: [texto, efecto en vidas]. Mezcla de terror absurdo y memes latinoamericanos.
const EVENTOS = [
  ['había una paloma hambrienta que te mató a picotazos', -1],
  ['había una abuela con sartén que te persiguió hasta la esquina', -2],
  ['había un perro con chanclas que te mordió el talón', -1],
  ['había una tía preguntando "¿y tú cuándo te casas?" hasta que te rendiste', -2],
  ['había un mariachi fantasma tocando solo para ti, y te quedaste sin aliento', -1],
  ['había un taxista que te cobró el doble y te dio la vuelta a la manzana', -1],
  ['había un vendedor de tamales que te regaló uno, y estaba delicioso', 1],
  ['había un señor con cara de "no sé de qué me hablas" que te dio un abrazo cálido', 1],
  ['había un cuarto vacío con un megáfono que gritaba "¡ESTO NO ES UN TEST!"', 0],
  ['había un bus que pasaba cada 3 minutos… y se llevó tu paciencia', -1],
  ['había un gato que se sentó en tu teclado y te tiró la partida', 0],
  ['había un cumpleaños con piñata, y te dieron el dulce más grande', 1],
  ['había una cumbia que empezó a sonar y te obligó a bailar hasta caer', -1],
  ['había un fantasma de la telenovela que lloró tanto que te mojó la cara', 0],
  ['había un pollo con cuchillo que te exigió tu dinero de la semana', -1],
  ['había un WiFi gratis y una sopa caliente, y te sentiste renovado', 0],
  ['había una señora que te regañó hasta el alma por no comer', -2],
  ['había un cuarto con un espejo que te mostró tu peor foto de perfil', -1],
  ['había un gordito con sombrero que te regaló un sticker de dinosaurio', 0],
  ['había un reguetón a todo volumen que te dejó sordo por un rato', -1],
  ['había una piscina de agua de horchata, y te curó todas las heridas', 1],
  ['había un chiste tan malo que te mató de risa', -2],
  ['había un abuelo que te contó su vida desde 1972', -1],
  ['había un mensaje de "te quiero" de tu ex, y te dio fuerzas', 1],
  ['había una manada de palomas de regalo, y te hicieron compañía', 0],
];

const RETOS = [
  'manda un audio susurrando "te estoy mirando"',
  'cambia tu foto de perfil por una sombra durante una hora',
  'escribe un párrafo de terror y envíalo al grupo',
  'deja que el grupo elija tu próximo estado de WhatsApp',
  'manda una foto de tu lugar más oscuro de casa',
];

const aleatorio = (n) => Math.floor(Math.random() * n);

function puertaAleatoria() {
  const [evento, efecto] = EVENTOS[aleatorio(EVENTOS.length)];
  return { detalle: DETALLES[aleatorio(DETALLES.length)], evento, efecto };
}

function elegirRonda() {
  const a = puertaAleatoria();
  let b = puertaAleatoria();
  // Evita que las dos puertas sean idénticas
  while (b.evento === a.evento || b.detalle === a.detalle) b = puertaAleatoria();
  return { puertas: [a, b] };
}

function textoRonda(juego) {
  const r = juego.ronda;
  return `🚪 *Ronda ${juego.numero}/${RONDAS}*\n\n1️⃣ Puerta ${r.puertas[0].detalle}\n2️⃣ Puerta ${r.puertas[1].detalle}\n\n@${U.userNum(juego.turno)}, elige una puerta escribiendo *1* o *2*.`;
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
  const reto = RETOS[aleatorio(RETOS.length)];
  let texto;
  if (va === vb) {
    texto = `⚰️ Empate: los dos terminan con ${va} vidas. Ambos reciben un reto: ${reto}.`;
  } else {
    const ganador = va > vb ? a : b;
    const perdedor = va > vb ? b : a;
    texto = `🏆 @${U.userNum(ganador)} sobrevive con ${g.vidas[ganador]} vidas.\n💀 @${U.userNum(perdedor)} pierde y recibe un reto: ${reto}.`;
  }
  sock.sendMessage(groupJid, { text: texto, mentions: g.players }).catch(() => {});
}

// Si el mensaje es 1 o 2 del jugador en turno, abre la puerta y aplica el evento
async function handleChoice(sock, groupJid, senderJid, msg, text) {
  const g = U.activeGames.get(groupJid);
  if (!g || g.type !== 'saw' || !g.started) return false;
  const t = (text || '').trim();
  if (t !== '1' && t !== '2') return false;
  if (U.userNum(senderJid) !== U.userNum(g.turno)) return false;

  const puerta = g.ronda.puertas[Number(t) - 1];
  g.vidas[g.turno] = Math.max(0, g.vidas[g.turno] + puerta.efecto);
  const efecto = puerta.efecto === 0 ? 'sin efecto' : `${puerta.efecto > 0 ? '+' : ''}${puerta.efecto} vida${Math.abs(puerta.efecto) > 1 ? 's' : ''}`;
  await sock.sendMessage(groupJid, {
    text: `Abriste la puerta ${t} y ${puerta.evento} (${efecto}). @${U.userNum(g.turno)} tiene ${g.vidas[g.turno]} vidas.`,
    mentions: [g.turno],
  }, { quoted: msg });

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
