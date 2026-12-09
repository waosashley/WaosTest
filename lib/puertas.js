const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const U = require('./utils');

// Situaciones globales: { siguiente, situaciones: [{ id, tipo, texto, vidas, media? }] }
// media = { archivo, tipo: 'audio'|'image'|'video'|'sticker', mimetype } (archivo en data/puertas_media/)
const ARCHIVO = 'puertas.json';
const datos = U.loadJSON(ARCHIVO, { siguiente: 1, situaciones: [] });
const guardar = () => U.saveJSON(ARCHIVO, datos);

const MEDIA_DIR = path.join(U.DATA_DIR, 'puertas_media');
if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
const EXT_MEDIA = { sticker: '.webp', image: '.jpg', video: '.mp4' };

const PUNTOS_INICIO = 0;
const PUNTOS_DEFAULT = 10;
const PUNTOS_MAX = 50;
const TIMEOUT_MS = 3 * 60 * 1000;
const MAX_TEXTO = 200;

const DETALLES = [
  'roja con un moño', 'verde con olor a sopa', 'con un cartel que dice "NO ABRIR"', 'azul con ruido de cumbia',
  'de madera con una calcomanía de la Virgen', 'negra y tibia al tacto', 'con un sticker de Shakira', 'que huele a café quemado',
  'con un letrero de "se renta"', 'pintada de morado con una mano dibujada', 'con un timbre que suena solo', 'dorada y ligeramente pegajosa',
];

const aleatorio = (n) => Math.floor(Math.random() * n);

function listar() {
  return datos.situaciones;
}

// Añade una situación. Devuelve su id.
// Descarga el medio citado a data/puertas_media y devuelve su descripción
async function guardarMedia(q) {
  const ext = q.type === 'audio' ? U.audioExtFromMime(q.media.mimetype) : EXT_MEDIA[q.type];
  const archivo = crypto.randomBytes(8).toString('hex') + ext;
  await U.downloadMediaTo(q.media, q.type, path.join(MEDIA_DIR, archivo));
  return { archivo, tipo: q.type, mimetype: q.media.mimetype || null };
}

function agregar(tipo, texto, vidas, media = null) {
  const id = datos.siguiente;
  datos.siguiente += 1;
  datos.situaciones.push({ id, tipo, texto, vidas, media });
  guardar();
  return id;
}

function obtener(id) {
  return datos.situaciones.find(s => s.id === id) || null;
}

function quitar(id) {
  const situacion = datos.situaciones.find(s => s.id === id);
  if (!situacion) return false;
  datos.situaciones = datos.situaciones.filter(s => s.id !== id);
  if (situacion.media) { try { fs.rmSync(path.join(MEDIA_DIR, situacion.media.archivo), { force: true }); } catch (e) {} }
  guardar();
  return true;
}

// Envía el medio de la situación (si tiene) antes del texto del resultado
async function enviarMedia(sock, groupJid, situacion, quoted) {
  const m = situacion.media;
  if (!m) return;
  const buffer = fs.readFileSync(path.join(MEDIA_DIR, m.archivo));
  if (m.tipo === 'sticker') return sock.sendMessage(groupJid, { sticker: buffer }, { quoted });
  if (m.tipo === 'image') return sock.sendMessage(groupJid, { image: buffer }, { quoted });
  if (m.tipo === 'video') return sock.sendMessage(groupJid, { video: buffer }, { quoted });
  const ogg = (m.mimetype || '').startsWith('audio/ogg');
  return sock.sendMessage(groupJid, { audio: buffer, mimetype: m.mimetype || 'audio/mpeg', ptt: ogg }, { quoted });
}

// Interpreta: positivo|negativo <texto> [1|2]. Devuelve { tipo, texto, vidas } o { error }.
function parsearAdd(args) {
  const TIPOS = { positivo: 'positivo', positiva: 'positivo', negativo: 'negativo', negativa: 'negativo' };
  const tipo = TIPOS[(args[0] || '').toLowerCase()];
  if (!tipo) return { error: 'El tipo debe ser *positivo* o *negativo* (también *positiva* / *negativa*).' };
  const resto = args.slice(1);
  const ultimo = resto[resto.length - 1];
  let vidas = null;
  if (ultimo === '1' || ultimo === '2') {
    vidas = Number(ultimo);
    resto.pop();
  }
  const texto = resto.join(' ').trim().replace(/^\((.*)\)$/, '$1').trim();
  if (!texto) return { error: 'Falta el texto de la situación.' };
  if (texto.length > MAX_TEXTO) return { error: `El texto es muy largo (máx. ${MAX_TEXTO} caracteres).` };
  if (tipo === 'negativo' && vidas === null) return { error: 'Las negativas necesitan vidas: 1 o 2 al final.' };
  return { tipo, texto, vidas: vidas ?? 1 };
}

// ---------- Partida ----------
function activa(groupJid) {
  return U.activeGames.get(groupJid)?.type === 'puertas' ? U.activeGames.get(groupJid) : null;
}

function armarTimeout(sock, groupJid, g) {
  if (g.timeout) clearTimeout(g.timeout);
  g.timeout = setTimeout(() => {
    if (U.activeGames.get(groupJid) !== g) return;
    U.activeGames.delete(groupJid);
    sock.sendMessage(groupJid, { text: '⏱️ La partida terminó por inactividad.' }).catch(() => {});
  }, TIMEOUT_MS);
}

function puertaAleatoria() {
  const s = listar()[aleatorio(listar().length)];
  return { detalle: DETALLES[aleatorio(DETALLES.length)], situacion: s };
}

function elegirRonda() {
  const a = puertaAleatoria();
  let b = puertaAleatoria();
  while (b.situacion.id === a.situacion.id || b.detalle === a.detalle) b = puertaAleatoria();
  return { puertas: [a, b] };
}

function textoRonda(g) {
  const r = g.ronda;
  return `🚪 *Ronda ${g.numero}*\n\n1️⃣ Puerta ${r.puertas[0].detalle}\n2️⃣ Puerta ${r.puertas[1].detalle}\n\n@${U.userNum(g.turno)}, elige escribiendo *1* o *2*.`;
}

function siguienteRonda(sock, groupJid, g) {
  g.numero += 1;
  if (g.numero > 1) g.turno = g.players.find(p => p !== g.turno);
  g.ronda = elegirRonda();
  sock.sendMessage(groupJid, { text: textoRonda(g), mentions: [g.turno] }).catch(() => {});
  armarTimeout(sock, groupJid, g);
}

function iniciar(sock, groupJid, g) {
  g.started = true;
  for (const p of g.players) g.vidas[p] = PUNTOS_INICIO;
  g.turno = g.players[aleatorio(2)];
  siguienteRonda(sock, groupJid, g);
}

// !puertas: crea la partida o une al segundo jugador (se inicia sola al llegar a 2)
async function unirOCrear(sock, groupJid, jid, meta = PUNTOS_DEFAULT) {
  if (!Number.isInteger(meta) || meta < 1 || meta > PUNTOS_MAX) return { error: `La meta debe ser un número entre 1 y ${PUNTOS_MAX}.` };
  if (listar().length < 2) return { error: 'Aún no hay situaciones suficientes. Una owner o VIP debe añadir al menos 2 con *!puertas add*.' };
  const g = activa(groupJid);
  if (!g) {
    U.activeGames.set(groupJid, { type: 'puertas', players: [jid], started: false, vidas: {}, meta, numero: 0, ronda: null, turno: null, timeout: null });
    armarTimeout(sock, groupJid, U.activeGames.get(groupJid));
    return { creada: true };
  }
  if (g.started) return { error: 'Ya hay una partida en curso.' };
  if (g.players.some(p => U.userNum(p) === U.userNum(jid))) return { error: 'Ya estás en la partida. Espera al otro jugador.' };
  g.players.push(jid);
  iniciar(sock, groupJid, g);
  return { iniciada: true };
}

function terminar(sock, groupJid, g) {
  if (g.timeout) clearTimeout(g.timeout);
  U.activeGames.delete(groupJid);
  const [a, b] = g.players;
  const va = g.vidas[a];
  const vb = g.vidas[b];
  const texto = `🏆 @${U.userNum(va > vb ? a : b)} gana con ${Math.max(va, vb)} vidas (meta: ${g.meta}).`;
  sock.sendMessage(groupJid, { text: texto, mentions: g.players }).catch(() => {});
}

// Resuelve la elección 1 o 2 del jugador en turno
async function handleChoice(sock, groupJid, senderJid, msg, text) {
  const g = activa(groupJid);
  if (!g || !g.started) return false;
  const t = (text || '').trim();
  if (t !== '1' && t !== '2') return false;
  if (U.userNum(senderJid) !== U.userNum(g.turno)) return false;

  const puerta = g.ronda.puertas[Number(t) - 1];
  const s = puerta.situacion;
  const cambioPedido = s.tipo === 'positivo' ? s.vidas : -s.vidas;
  const anterior = g.vidas[g.turno];
  // Las vidas nunca bajan de 0: el cambio real es el que se aplica, no el de la situación
  g.vidas[g.turno] = Math.max(0, anterior + cambioPedido);
  const cambio = g.vidas[g.turno] - anterior;
  const efecto = `${cambio > 0 ? '+' : ''}${cambio} vida${Math.abs(cambio) === 1 ? '' : 's'}`;
  const evento = s.texto.charAt(0).toLowerCase() + s.texto.slice(1);
  const vidasTxt = `${g.vidas[g.turno]} vida${g.vidas[g.turno] === 1 ? '' : 's'} (meta ${g.meta})`;
  await enviarMedia(sock, groupJid, s, msg);
  await sock.sendMessage(groupJid, {
    text: `Abriste la puerta ${t} y ${evento} (${efecto}). @${U.userNum(g.turno)} tiene ${vidasTxt}.`,
    mentions: [g.turno],
  }, { quoted: msg });

  if (g.vidas[g.turno] >= g.meta) terminar(sock, groupJid, g);
  else siguienteRonda(sock, groupJid, g);
  return true;
}

function detener(groupJid) {
  const g = activa(groupJid);
  if (g?.timeout) clearTimeout(g.timeout);
  U.activeGames.delete(groupJid);
}

// Vista previa de una situación (sin partida ni puntuación): el medio y el resultado tal como saldrían
async function previsualizar(sock, groupJid, situacion, quoted) {
  await enviarMedia(sock, groupJid, situacion, quoted);
  const cambio = situacion.tipo === 'positivo' ? situacion.vidas : -situacion.vidas;
  const efecto = `${cambio > 0 ? '+' : ''}${cambio} vida${Math.abs(cambio) === 1 ? '' : 's'}`;
  const evento = situacion.texto.charAt(0).toLowerCase() + situacion.texto.slice(1);
  return sock.sendMessage(groupJid, { text: `[Vista previa #${situacion.id}] Abriste la puerta y ${evento} (${efecto}).` }, { quoted });
}

module.exports = { PUNTOS_MAX, PUNTOS_DEFAULT, listar, agregar, quitar, parsearAdd, guardarMedia, previsualizar, obtener, unirOCrear, handleChoice, detener, activa };
