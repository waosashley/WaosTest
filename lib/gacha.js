const fs = require('fs');
const path = require('path');
const U = require('./utils');
const AniList = require('./anilist');
const Wikidata = require('./wikidata');
const { formatoTiempo } = require('./economy');

// Gacha por grupo: { [groupJid]: { personajes: { [id]: personaje }, cooldowns: { [num]: { rw, c, voto } } } }
// personaje: { id, nombre, fuente, valor, genero, duenoJid, creado }
const ARCHIVO = 'gacha.json';
const IMAGENES_DIR = path.join(__dirname, '..', 'data', 'gacha');
if (!fs.existsSync(IMAGENES_DIR)) fs.mkdirSync(IMAGENES_DIR, { recursive: true });
const datos = U.loadJSON(ARCHIVO, {});

const MIN = 60 * 1000;
const COOLDOWNS = { rw: 5 * MIN, c: 5 * MIN, voto: 3 * 60 * MIN };
const PROTEGIDO_MS = 20 * 1000;
const EXPIRA_MS = 60 * 1000;
const VOTO_MIN = 35;
const VOTO_MAX = 50;
const VALOR_EXTERNO = 100;
// Probabilidad de que !rw saque una waifu personalizada cuando existe alguna (si no, sale de AniList)
const PROB_PERSONALIZADO = 0.5;
const CLAVE_MODO_TEST = 'modoTest';

// Rolls de !rw activos: msgId del mensaje del bot → { groupJid, personajeId, autor, creado }. Viven en memoria.
const rolls = new Map();

const guardar = () => U.saveJSON(ARCHIVO, datos);

function grupo(groupJid) {
  if (!datos[groupJid]) datos[groupJid] = { personajes: {}, cooldowns: {} };
  return datos[groupJid];
}

function listar(groupJid) {
  return Object.values(grupo(groupJid).personajes);
}

function personaje(groupJid, id) {
  return grupo(groupJid).personajes[id] || null;
}

function rutaImagen(p) {
  return path.join(IMAGENES_DIR, `${p.id}.jpg`);
}

// origen: 'personalizado' (!gacha add), 'anilist' o 'wikidata' (sacados de fuentes externas por !rw)
const ORIGENES_EXTERNOS = ['anilist', 'wikidata'];

function crear(groupJid, { nombre, fuente, valor, genero, origen = 'personalizado', anilistId = null, wikidataId = null }, imagen) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(path.join(IMAGENES_DIR, `${id}.jpg`), imagen);
  const p = { id, nombre, fuente, valor, genero, origen, anilistId, wikidataId, duenoJid: null, creado: Date.now() };
  grupo(groupJid).personajes[id] = p;
  guardar();
  return p;
}

function personalizados(groupJid) {
  return listar(groupJid).filter(p => !ORIGENES_EXTERNOS.includes(p.origen));
}

function aleatorioPersonalizado(groupJid) {
  const lista = personalizados(groupJid);
  return lista.length ? lista[Math.floor(Math.random() * lista.length)] : null;
}

// Devuelve el personaje externo ya registrado en el grupo o lo crea descargando su imagen. Null si falla la descarga.
async function registrarExterno(groupJid, origen, datosExt, descargarImagen) {
  const idCampo = origen === 'anilist' ? 'anilistId' : 'wikidataId';
  const existente = listar(groupJid).find(p => p.origen === origen && p[idCampo] === datosExt[idCampo]);
  if (existente) return existente;
  let imagen;
  try {
    imagen = await descargarImagen(datosExt.imagenUrl);
  } catch (e) {
    console.error('[GACHA-EXTERNO-IMG]', origen, e.message);
    return null;
  }
  return crear(groupJid, { ...datosExt, valor: VALOR_EXTERNO, origen }, imagen);
}

// Busca por nombre sin distinguir mayúsculas ni tildes. Devuelve { personaje } | { ambiguos: [nombres] } | {}
function buscar(groupJid, texto) {
  const q = U.normalizeText(texto).trim();
  if (!q) return {};
  const todos = listar(groupJid);
  const exactos = todos.filter(p => U.normalizeText(p.nombre) === q);
  if (exactos.length === 1) return { personaje: exactos[0] };
  const candidatos = exactos.length ? exactos : todos.filter(p => U.normalizeText(p.nombre).includes(q));
  if (candidatos.length === 1) return { personaje: candidatos[0] };
  if (candidatos.length > 1) return { ambiguos: candidatos.map(p => p.nombre) };
  return {};
}

function mensajeBusqueda(res, texto) {
  if (res.ambiguos) return `🔎 Hay varios personajes que coinciden con *${texto}*: ${res.ambiguos.join(', ')}. Escribe el nombre completo.`;
  return `❌ No encontré ningún personaje llamado *${texto}*.`;
}

// Fuentes externas de !rw. categoria: 'anime' | 'juego' | 'pelicula' (la usa !rw test para forzar una)
const FUENTES_EXTERNAS = [
  { categoria: 'anime', origen: 'anilist', buscar: () => AniList.personajeAleatorio(), descargar: AniList.descargarImagen },
  { categoria: 'juego', origen: 'wikidata', buscar: () => Wikidata.personajeAleatorio('juego'), descargar: Wikidata.descargarImagen },
  { categoria: 'pelicula', origen: 'wikidata', buscar: () => Wikidata.personajeAleatorio('pelicula'), descargar: Wikidata.descargarImagen },
];

// Sin categoría: a veces una personalizada y si no una fuente externa en orden aleatorio.
// Con categoría (solo modo test): solo esa fuente, sin respaldo, para comprobar qué sale.
async function elegirParaRoll(groupJid, categoria = null) {
  if (!categoria && personalizados(groupJid).length && Math.random() < PROB_PERSONALIZADO) return aleatorioPersonalizado(groupJid);
  const fuentes = categoria ? FUENTES_EXTERNAS.filter(f => f.categoria === categoria) : U.shuffle(FUENTES_EXTERNAS);
  for (const f of fuentes) {
    try {
      const datos = await f.buscar();
      if (!datos) continue;
      const p = await registrarExterno(groupJid, f.origen, datos, f.descargar);
      if (p) return p;
    } catch (e) {
      console.error(`[GACHA-${f.categoria.toUpperCase()}]`, e.message);
    }
  }
  return categoria ? null : aleatorioPersonalizado(groupJid);
}

function esDueno(p, jid) {
  return !!p.duenoJid && U.userNum(p.duenoJid) === U.userNum(jid);
}

function restanteCooldown(groupJid, jid, clave) {
  if (modoTest() && U.isBotOwner(jid)) return 0;
  const ultimo = grupo(groupJid).cooldowns[U.userNum(jid)]?.[clave] || 0;
  return Math.max(0, ultimo + COOLDOWNS[clave] - Date.now());
}

// Modo test (global): la owner no tiene cooldowns en el gacha. Se guarda como clave reservada (los grupos terminan en @g.us).
function modoTest() {
  return datos[CLAVE_MODO_TEST] === true;
}

function setModoTest(on) {
  datos[CLAVE_MODO_TEST] = on;
  guardar();
}

function marcarCooldown(groupJid, jid, clave) {
  const cd = grupo(groupJid).cooldowns;
  const num = U.userNum(jid);
  cd[num] = { ...cd[num], [clave]: Date.now() };
  guardar();
}

function reclamar(groupJid, p, jid) {
  p.duenoJid = jid;
  guardar();
}

function votar(groupJid, p, jid) {
  const sumado = Math.floor(Math.random() * (VOTO_MAX - VOTO_MIN + 1)) + VOTO_MIN;
  p.valor += sumado;
  marcarCooldown(groupJid, jid, 'voto');
  return sumado;
}

function harem(groupJid, jid) {
  const lista = listar(groupJid).filter(p => esDueno(p, jid)).sort((a, b) => b.valor - a.valor);
  const total = lista.reduce((suma, p) => suma + p.valor, 0);
  return { lista, total };
}

function textoFicha(p) {
  const estado = p.duenoJid ? `@${U.userNum(p.duenoJid)}` : 'Libre';
  return [
    `• Nombre » *${p.nombre}*`,
    `⚥ Género » *${p.genero}*`,
    `Valor » *${p.valor}*`,
    `♡ Estado » *${estado}*`,
    `❖ Fuente » *${p.fuente}*`,
    'El valor se obtiene mediante el !vote (nombre de personaje)',
  ].join('\n');
}

function registrarRoll(msgId, roll) {
  const ahora = Date.now();
  for (const [id, r] of rolls) if (ahora - r.creado > EXPIRA_MS) rolls.delete(id);
  rolls.set(msgId, roll);
}

function obtenerRoll(msgId) {
  return rolls.get(msgId) || null;
}

function cerrarRoll(msgId) {
  rolls.delete(msgId);
}

module.exports = {
  PROTEGIDO_MS, EXPIRA_MS, VOTO_MIN, VOTO_MAX, PROB_PERSONALIZADO,
  formatoTiempo, listar, personaje, rutaImagen, crear, registrarExterno, personalizados, aleatorioPersonalizado,
  buscar, mensajeBusqueda, esDueno, elegirParaRoll,
  restanteCooldown, marcarCooldown, modoTest, setModoTest, reclamar, votar, harem, textoFicha,
  registrarRoll, obtenerRoll, cerrarRoll,
};
