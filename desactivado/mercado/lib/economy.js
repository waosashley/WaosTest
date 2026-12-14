const U = require('./utils');

// Economía por grupo: { [groupJid]: { on: boolean, usuarios: { [numero]: { nombre, saldo, ultimoDiario, ultimoTrabajo } } } }
const ARCHIVO = 'economy.json';
const datos = U.loadJSON(ARCHIVO, {});

const DIARIO_MS = 24 * 60 * 60 * 1000;
const TRABAJO_MS = 60 * 1000;
const CRIMEN_MS = 5 * 60 * 1000;
const DIARIO_MONEDAS = 500;
const TRABAJO_MIN = 50;
const TRABAJO_MAX = 200;
const ROBO_MS = 60 * 60 * 1000;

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
  const actual = g.usuarios[num] || {};
  const p = { saldo: 0, banco: 0, ultimoDiario: 0, ultimoTrabajo: 0, ultimoRobo: 0, ultimoCrimen: 0, ...actual, nombre: nombre || actual.nombre || num };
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

// Mueve monedas entre cartera y banco. cantidad puede ser un número o 'all'. Devuelve la cantidad movida o null si no es válida.
function mover(groupJid, jid, origen, destino, cantidad) {
  const p = perfil(groupJid, jid);
  const disponible = p[origen];
  const n = cantidad === 'all' ? disponible : cantidad;
  if (!Number.isInteger(n) || n <= 0 || n > disponible) return null;
  guardarPerfil(groupJid, jid, { [origen]: disponible - n, [destino]: p[destino] + n });
  return n;
}

// Convierte un argumento ('all' o número entero positivo) en cantidad, comprobando que cabe en la cartera.
function cantidadCartera(arg, saldo) {
  const texto = String(arg || '').toLowerCase();
  const n = texto === 'all' ? saldo : Number(texto);
  return Number.isInteger(n) && n > 0 && n <= saldo ? n : null;
}

// Transfiere monedas de la cartera de una persona a la de otra. Devuelve la cantidad o null si no es válida.
function transferir(groupJid, origenJid, destinoJid, cantidad) {
  const origen = perfil(groupJid, origenJid);
  const n = cantidadCartera(cantidad, origen.saldo);
  if (n === null) return null;
  guardarPerfil(groupJid, origenJid, { saldo: origen.saldo - n });
  cobrar(groupJid, destinoJid, n);
  return n;
}

// Saldos del usuario en todos los grupos donde tiene cartera
function saldosDe(jid) {
  const num = U.userNum(jid);
  return Object.entries(datos)
    .filter(([, g]) => g.usuarios?.[num])
    .map(([groupJid, g]) => ({ groupJid, saldo: g.usuarios[num].saldo || 0 }));
}

const depositar = (groupJid, jid, cantidad) => mover(groupJid, jid, 'saldo', 'banco', cantidad);
const retirar = (groupJid, jid, cantidad) => mover(groupJid, jid, 'banco', 'saldo', cantidad);

// Robo: 45% de éxito y se lleva entre el 10% y el 30% de la cartera de la víctima.
// Si falla, paga una multa de hasta el 10% de su cartera (mínimo 10).
function robar(groupJid, ladronJid, victimaJid) {
  const ladron = perfil(groupJid, ladronJid);
  const victima = perfil(groupJid, victimaJid);
  if (victima.saldo <= 0) return { ok: false, motivo: 'sinDinero' };
  if (Math.random() < 0.45) {
    const botin = Math.max(1, Math.floor(victima.saldo * (aleatorio(10, 30) / 100)));
    guardarPerfil(groupJid, victimaJid, { saldo: victima.saldo - botin });
    guardarPerfil(groupJid, ladronJid, { saldo: ladron.saldo + botin, ultimoRobo: Date.now() });
    return { ok: true, botin };
  }
  const multa = Math.min(ladron.saldo, Math.max(10, Math.floor(ladron.saldo * 0.1)));
  guardarPerfil(groupJid, ladronJid, { saldo: ladron.saldo - multa, ultimoRobo: Date.now() });
  return { ok: false, motivo: 'fallo', multa };
}

module.exports = {
  activa, setActiva, perfil, guardarPerfil, cobrar, ranking, restante, formatoTiempo, aleatorio,
  depositar, retirar, robar, cantidadCartera, transferir, saldosDe,
  DIARIO_MS, TRABAJO_MS, CRIMEN_MS, DIARIO_MONEDAS, TRABAJO_MIN, TRABAJO_MAX, ROBO_MS,
};
