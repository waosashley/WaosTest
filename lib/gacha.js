const fs = require('fs');
const path = require('path');
const U = require('./utils');
const { formatoTiempo } = require('./economy');

// Gacha por grupo: { [groupJid]: { personajes: { [id]: personaje }, cooldowns: { [num]: { rw, c, voto } } } }
// personaje: { id, nombre, fuente, valor, genero, duenoJid, creado }
const ARCHIVO = 'gacha.json';
const IMAGENES_DIR = path.join(__dirname, '..', 'data', 'gacha');
if (!fs.existsSync(IMAGENES_DIR)) fs.mkdirSync(IMAGENES_DIR, { recursive: true });
const datos = U.loadJSON(ARCHIVO, {});

const MIN = 60 * 1000;
const COOLDOWNS = { rw: 5 * MIN, rg: 5 * MIN, c: 5 * MIN, voto: 3 * 60 * MIN };
const PROTEGIDO_MS = 20 * 1000;
const EXPIRA_MS = 60 * 1000;
const VOTO_MIN = 35;
const VOTO_MAX = 50;
const CLAVE_MODO_TEST = 'modoTest';
const CLAVE_GLOBAL = 'gachaGlobal';
const CLAVE_CATALOGO = 'catalogoPersonalizados';
const CLAVE_SNAPSHOT = 'snapshotTest';

// Rolls de !rw activos: msgId del mensaje del bot → { groupJid, personajeId, autor, creado }. Viven en memoria.
const rolls = new Map();

const guardar = () => U.saveJSON(ARCHIVO, datos);

function grupo(groupJid) {
  if (!datos[groupJid]) datos[groupJid] = { personajes: {}, cooldowns: {} };
  return datos[groupJid];
}

// Catálogo global de personajes personalizados (!gacha add). Dueño y valor se guardan por grupo en grupo.estado.
function catalogo() {
  if (!datos[CLAVE_CATALOGO]) datos[CLAVE_CATALOGO] = {};
  return datos[CLAVE_CATALOGO];
}

function estadoPersonalizado(groupJid, id) {
  const g = grupo(groupJid);
  if (!g.estado) g.estado = {};
  if (!g.estado[id]) g.estado[id] = { valor: catalogo()[id].valor, duenoJid: null };
  return g.estado[id];
}

// Une la definición global con el estado del grupo. Los externos (AniList, RAWG) viven completos en el grupo.
function completo(groupJid, id) {
  const def = catalogo()[id];
  if (!def) return grupo(groupJid).personajes[id] || null;
  return { ...def, ...estadoPersonalizado(groupJid, id) };
}

function listar(groupJid) {
  const ids = new Set([...Object.keys(grupo(groupJid).personajes), ...Object.keys(catalogo())]);
  return [...ids].map(id => completo(groupJid, id));
}

function personaje(groupJid, id) {
  return completo(groupJid, id);
}

function rutaImagen(p) {
  return path.join(IMAGENES_DIR, `${p.id}.jpg`);
}

function crear({ nombre, fuente, valor, genero }, imagen) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(path.join(IMAGENES_DIR, `${id}.jpg`), imagen);
  const p = { id, nombre, fuente, valor, genero, origen: 'personalizado', creado: Date.now() };
  catalogo()[id] = p;
  guardar();
  return { ...p, duenoJid: null };
}

// Personaje o juego de una fuente externa (AniList, RAWG). Si ya existe en el grupo se reutiliza y no se vuelve a guardar la imagen.
function crearExterno(groupJid, { id, nombre, fuente, genero, enlace, origen, valor, rareza }, imagen) {
  const existente = grupo(groupJid).personajes[id];
  if (existente) return existente;
  fs.writeFileSync(path.join(IMAGENES_DIR, `${id}.jpg`), imagen);
  const p = { id, nombre, fuente, valor, rareza, genero, enlace, origen, duenoJid: null, creado: Date.now() };
  grupo(groupJid).personajes[id] = p;
  guardar();
  return p;
}

function personalizados(groupJid) {
  return listar(groupJid).filter(p => p.origen === 'personalizado');
}

function aleatorioPersonalizado(groupJid) {
  const lista = personalizados(groupJid);
  return lista.length ? lista[Math.floor(Math.random() * lista.length)] : null;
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

// Copia del estado de juego (catálogo, personajes, dueños, valores y cooldowns) para deshacer el modo test.
function capturarSnapshot() {
  const grupos = {};
  for (const [k, g] of Object.entries(datos)) {
    if (g?.personajes) grupos[k] = JSON.parse(JSON.stringify({ personajes: g.personajes, estado: g.estado || {}, cooldowns: g.cooldowns }));
  }
  return { catalogo: JSON.parse(JSON.stringify(catalogo())), grupos };
}

// Deshace lo hecho durante el modo test. Conserva los interruptores de activación de cada grupo.
function restaurarSnapshot(snap) {
  const idsAntes = new Set([...Object.keys(snap.catalogo), ...Object.values(snap.grupos).flatMap(g => Object.keys(g.personajes))]);
  const idsAhora = new Set([...Object.keys(catalogo()), ...Object.values(datos).flatMap(g => (g?.personajes ? Object.keys(g.personajes) : []))]);
  for (const id of idsAhora) {
    if (!idsAntes.has(id)) fs.rmSync(path.join(IMAGENES_DIR, `${id}.jpg`), { force: true });
  }

  datos[CLAVE_CATALOGO] = snap.catalogo;
  for (const [k, g] of Object.entries(datos)) {
    if (!g?.personajes) continue;
    Object.assign(g, snap.grupos[k] || { personajes: {}, estado: {}, cooldowns: {} });
  }
}

function setModoTest(on) {
  if (on && !modoTest()) datos[CLAVE_SNAPSHOT] = capturarSnapshot();
  if (!on && modoTest() && datos[CLAVE_SNAPSHOT]) {
    restaurarSnapshot(datos[CLAVE_SNAPSHOT]);
    delete datos[CLAVE_SNAPSHOT];
  }
  datos[CLAVE_MODO_TEST] = on;
  guardar();
}

// Interruptor global (solo owner). Viene encendido: si se apaga, nadie usa el gacha.
function globalActivo() {
  return datos[CLAVE_GLOBAL] !== false;
}

function setGlobalActivo(on) {
  datos[CLAVE_GLOBAL] = on;
  guardar();
}

// Interruptor por grupo (admins). Viene apagado.
function grupoActivo(groupJid) {
  return grupo(groupJid).activo === true;
}

function setGrupoActivo(groupJid, on) {
  grupo(groupJid).activo = on;
  guardar();
}

// Comandos de uso (!rw, !c, !vote…): los owners solo dependen del modo test; el resto necesita
// el global y el interruptor del grupo encendidos.
function puedeUsar(groupJid, jid) {
  if (U.isBotOwner(jid)) return modoTest();
  return globalActivo() && grupoActivo(groupJid);
}

function marcarCooldown(groupJid, jid, clave) {
  const cd = grupo(groupJid).cooldowns;
  const num = U.userNum(jid);
  cd[num] = { ...cd[num], [clave]: Date.now() };
  guardar();
}

// Escribe cambios en el personaje del grupo. Los personalizados guardan dueño y valor por grupo; los externos, en el propio objeto.
function escribir(groupJid, p, cambios) {
  Object.assign(p, cambios);
  if (catalogo()[p.id]) Object.assign(estadoPersonalizado(groupJid, p.id), cambios);
  guardar();
}

function reclamar(groupJid, p, jid) {
  escribir(groupJid, p, { duenoJid: jid });
}

function votar(groupJid, p, jid) {
  const sumado = Math.floor(Math.random() * (VOTO_MAX - VOTO_MIN + 1)) + VOTO_MIN;
  escribir(groupJid, p, { valor: p.valor + sumado });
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
    ...(p.rareza ? [`★ Rareza » *${p.rareza}*`] : []),
    `♡ Estado » *${estado}*`,
    `❖ Fuente » *${p.fuente}*`,
    ...(p.enlace ? [`🔗 ${p.enlace}`] : []),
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

// Migración única: los personalizados guardados en cada grupo pasan al catálogo global.
// Su dueño y valor actuales se conservan en el grupo de origen.
function migrarPersonalizados() {
  let cambio = false;
  for (const g of Object.values(datos)) {
    if (!g?.personajes) continue;
    for (const [id, p] of Object.entries(g.personajes)) {
      if (p.origen !== 'personalizado') continue;
      if (!catalogo()[id]) {
        catalogo()[id] = { id, nombre: p.nombre, fuente: p.fuente, valor: p.valor, genero: p.genero, origen: 'personalizado', creado: p.creado };
      }
      if (!g.estado) g.estado = {};
      if (!g.estado[id]) g.estado[id] = { valor: p.valor, duenoJid: p.duenoJid };
      delete g.personajes[id];
      cambio = true;
    }
  }
  if (cambio) guardar();
}
migrarPersonalizados();

module.exports = {
  PROTEGIDO_MS, EXPIRA_MS, VOTO_MIN, VOTO_MAX,
  formatoTiempo, listar, personaje, rutaImagen, crear, crearExterno, personalizados, aleatorioPersonalizado,
  buscar, mensajeBusqueda, esDueno,
  restanteCooldown, marcarCooldown, modoTest, setModoTest, globalActivo, setGlobalActivo, grupoActivo, setGrupoActivo, puedeUsar,
  reclamar, votar, harem, textoFicha,
  registrarRoll, obtenerRoll, cerrarRoll,
};
