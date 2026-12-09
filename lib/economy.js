const U = require('./utils');

// Economía por grupo: { [groupJid]: { on: boolean, usuarios: { [numero]: { nombre, saldo, ultimoDiario, ultimoTrabajo } } } }
const ARCHIVO = 'economy.json';
const datos = U.loadJSON(ARCHIVO, {});

const DIARIO_MS = 24 * 60 * 60 * 1000;
const TRABAJO_MS = 30 * 60 * 1000;
const DIARIO_MONEDAS = 500;
const TRABAJO_MIN = 50;
const TRABAJO_MAX = 200;

const guardar = () => U.saveJSON(ARCHIVO, datos);

function grupo(groupJid) {
  return datos[groupJid] || { on: false, usuarios: {} };
}

function activa(groupJid) {
  return grupo(groupJid).on;
}

function setActiva(groupJid, on) {
  datos[groupJid] = { ...grupo(groupJid), on };
  guardar();
}

// Crea o devuelve el perfil del usuario en el grupo
function perfil(groupJid, jid, nombre) {
  const g = grupo(groupJid);
  const num = U.userNum(jid);
  const actual = g.usuarios[num] || { saldo: 0, ultimoDiario: 0, ultimoTrabajo: 0 };
  const p = { ...actual, nombre: nombre || actual.nombre || num };
  datos[groupJid] = { ...g, usuarios: { ...g.usuarios, [num]: p } };
  return p;
}

function guardarPerfil(groupJid, jid, cambios) {
  const g = grupo(groupJid);
  const num = U.userNum(jid);
  datos[groupJid] = { ...g, usuarios: { ...g.usuarios, [num]: { ...perfil(groupJid, jid), ...cambios } } };
  guardar();
}

// Milisegundos que faltan para poder volver a usar un cooldown (0 si ya se puede)
function restante(ultimo, cooldown) {
  return Math.max(0, ultimo + cooldown - Date.now());
}

function formatoTiempo(ms) {
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

function cobrar(groupJid, jid, cantidad) {
  const p = perfil(groupJid, jid);
  guardarPerfil(groupJid, jid, { saldo: p.saldo + cantidad });
}

function ranking(groupJid, limite = 10) {
  return Object.entries(grupo(groupJid).usuarios)
    .map(([num, u]) => ({ num, nombre: u.nombre, saldo: u.saldo }))
    .sort((a, b) => b.saldo - a.saldo)
    .slice(0, limite);
}

function aleatorio(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

module.exports = {
  activa, setActiva, perfil, guardarPerfil, cobrar, ranking, restante, formatoTiempo, aleatorio,
  DIARIO_MS, TRABAJO_MS, DIARIO_MONEDAS, TRABAJO_MIN, TRABAJO_MAX,
};
