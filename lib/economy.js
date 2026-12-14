const U = require('./utils');

// Economía por grupo: { [groupJid]: { on: boolean, usuarios: { [numero]: perfil } } }
const ARCHIVO = 'economia.json';
const datos = U.loadJSON(ARCHIVO, {});

const DIA_MS = 24 * 60 * 60 * 1000;
const TRABAJO_MS = 60 * 1000;
const MENDIGAR_MS = 2 * 60 * 1000;
const CRIMEN_MS = 5 * 60 * 1000;
const ARRIESGADO_MS = 10 * 60 * 1000;
const ROBO_MS = 60 * 60 * 1000;
const SEMANA_MS = 7 * DIA_MS;
const MES_MS = 30 * DIA_MS;

const MENDIGAR_MIN = 10;
const MENDIGAR_MAX = 40;
const MONTO_MIN = 15000;
const MONTO_MAX = 30000;
const MONTO_RARO_MAX = 50000;
const PROB_MONTO_RARO = 0.05;
const DIARIO_BASE = 5000;
const SEMANAL_BASE = 500000;
const MENSUAL_MONEDAS = 5000000;
const ROBO_MINIMO = 100;
const ROBO_BOTIN_MIN = 70000;
const ROBO_BOTIN_MAX = 150000;
const ROBO_EXITO = 0.45;
const GANZUA_EXITO = 0.65;

// Artículos de la tienda. El precio es por unidad.
const TIENDA = [
  { id: 1, clave: 'escudo', nombre: 'Escudo anti-robo', precio: 15000, desc: 'Al usarlo, bloquea el próximo robo exitoso contra ti (se gasta al bloquear).' },
  { id: 2, clave: 'ganzua', nombre: 'Ganzúa', precio: 30000, desc: 'Al usarla, tu próximo robo tiene más probabilidad de éxito.' },
  { id: 3, clave: 'amuleto', nombre: 'Amuleto de la suerte', precio: 1000000, desc: 'Objeto coleccionable. Sin efecto, solo para presumir.' },
];

const PERFIL_BASE = {
  wallet: 0, bank: 0, inv: {},
  ultimoTrabajo: 0, ultimoMendigar: 0, ultimoCrimen: 0, ultimoArriesgado: 0, ultimoRobo: 0,
  ultimoDiario: 0, rachaDiaria: 0, ultimoSemanal: 0, rachaSemanal: 0, ultimoMensual: 0,
  escudoActivo: false, ganzuaActiva: false,
};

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
  const p = { ...PERFIL_BASE, inv: {}, ...actual, nombre: nombre || actual.nombre || num };
  datos[groupJid] = { ...g, usuarios: { ...g.usuarios, [num]: p } };
  return p;
}

// Solo lectura: nombre guardado del usuario en el grupo, sin crear perfil.
function nombreEnGrupo(groupJid, jid) {
  return datos[groupJid]?.usuarios?.[U.userNum(jid)]?.nombre || null;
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

function aleatorio(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// Monto de trabajo, golpe o encargo: casi siempre 15000-30000; en un 5 % de los casos, 30001-50000
function montoRiesgo() {
  return Math.random() < PROB_MONTO_RARO
    ? aleatorio(MONTO_MAX + 1, MONTO_RARO_MAX)
    : aleatorio(MONTO_MIN, MONTO_MAX);
}

// Convierte un argumento ('all'/'todo' o entero positivo) en cantidad, comprobando que cabe en 'disponible'. Devuelve null si no es válida.
function cantidad(arg, disponible) {
  const texto = String(arg || '').toLowerCase();
  const n = texto === 'all' || texto === 'todo' ? disponible : Number(texto);
  return Number.isInteger(n) && n > 0 && n <= disponible ? n : null;
}

// Mueve monedas entre cartera (wallet) y banco (bank). Devuelve la cantidad movida o null.
function mover(groupJid, jid, origen, destino, arg) {
  const p = perfil(groupJid, jid);
  const n = cantidad(arg, p[origen]);
  if (n === null) return null;
  guardarPerfil(groupJid, jid, { [origen]: p[origen] - n, [destino]: p[destino] + n });
  return n;
}

const depositar = (groupJid, jid, arg) => mover(groupJid, jid, 'wallet', 'bank', arg);
const retirar = (groupJid, jid, arg) => mover(groupJid, jid, 'bank', 'wallet', arg);

// Transfiere monedas de la cartera de una persona a la de otra. Devuelve la cantidad o null.
function transferir(groupJid, origenJid, destinoJid, arg) {
  const origen = perfil(groupJid, origenJid);
  const n = cantidad(arg, origen.wallet);
  if (n === null) return null;
  guardarPerfil(groupJid, origenJid, { wallet: origen.wallet - n });
  const destino = perfil(groupJid, destinoJid);
  guardarPerfil(groupJid, destinoJid, { wallet: destino.wallet + n });
  return n;
}

// Éxito: roba entre 70 000 y 150 000 (o todo lo que tenga la víctima si tiene menos). Si la víctima tiene escudo, bloquea ese robo y el escudo se gasta. Fallo: multa de hasta el 10% de la cartera del ladrón (mínimo 10).
function robar(groupJid, ladronJid, victimaJid) {
  const ladron = perfil(groupJid, ladronJid);
  const victima = perfil(groupJid, victimaJid);
  if (victima.wallet < ROBO_MINIMO) return { ok: false, motivo: 'sinDinero' };

  const exito = Math.random() < (ladron.ganzuaActiva ? GANZUA_EXITO : ROBO_EXITO);
  if (exito && victima.escudoActivo) {
    guardarPerfil(groupJid, victimaJid, { escudoActivo: false });
    guardarPerfil(groupJid, ladronJid, { ultimoRobo: Date.now(), ganzuaActiva: false });
    return { ok: false, motivo: 'escudo' };
  }
  if (exito) {
    const botin = Math.min(victima.wallet, aleatorio(ROBO_BOTIN_MIN, ROBO_BOTIN_MAX));
    guardarPerfil(groupJid, victimaJid, { wallet: victima.wallet - botin });
    guardarPerfil(groupJid, ladronJid, { wallet: ladron.wallet + botin, ultimoRobo: Date.now(), ganzuaActiva: false });
    return { ok: true, botin };
  }
  const multa = Math.min(ladron.wallet, Math.max(10, Math.floor(ladron.wallet * 0.1)));
  guardarPerfil(groupJid, ladronJid, { wallet: ladron.wallet - multa, ultimoRobo: Date.now(), ganzuaActiva: false });
  return { ok: false, motivo: 'fallo', multa };
}

// Recompensa con racha: cada periodo seguido (dentro de 2 periodos del anterior) multiplica la base por el número de racha.
function reclamarRacha(groupJid, jid, { campo, rachaCampo, periodoMs, base }) {
  const p = perfil(groupJid, jid);
  const ahora = Date.now();
  const espera = restante(p[campo], periodoMs);
  if (espera > 0) return { espera };
  const continua = p[campo] && ahora - p[campo] < 2 * periodoMs;
  const racha = continua ? p[rachaCampo] + 1 : 1;
  const monedas = base * racha;
  guardarPerfil(groupJid, jid, { wallet: p.wallet + monedas, [campo]: ahora, [rachaCampo]: racha });
  return { monedas, racha };
}

const reclamarDiario = (groupJid, jid) => reclamarRacha(groupJid, jid, { campo: 'ultimoDiario', rachaCampo: 'rachaDiaria', periodoMs: DIA_MS, base: DIARIO_BASE });
const reclamarSemanal = (groupJid, jid) => reclamarRacha(groupJid, jid, { campo: 'ultimoSemanal', rachaCampo: 'rachaSemanal', periodoMs: SEMANA_MS, base: SEMANAL_BASE });

// Cobra una recompensa periódica (semanal o mensual) guardando la fecha en 'campo'.
function reclamarPeriodo(groupJid, jid, campo, periodoMs, monedas) {
  const p = perfil(groupJid, jid);
  const espera = restante(p[campo], periodoMs);
  if (espera > 0) return { espera };
  guardarPerfil(groupJid, jid, { wallet: p.wallet + monedas, [campo]: Date.now() });
  return { monedas };
}

// Busca un artículo de la tienda por id, clave o nombre (sin distinguir mayúsculas)
function buscarArticulo(texto) {
  const t = String(texto || '').toLowerCase();
  return TIENDA.find(a => String(a.id) === t || a.clave === t || a.nombre.toLowerCase() === t) || null;
}

// Compra n unidades de un artículo con la cartera. Devuelve { item, n, coste } o { error }.
function comprar(groupJid, jid, item, n) {
  const p = perfil(groupJid, jid);
  const coste = item.precio * n;
  if (p.wallet < coste) return { error: `No tienes suficientes monedas en la cartera (necesitas ${coste}).` };
  guardarPerfil(groupJid, jid, { wallet: p.wallet - coste, inv: { ...p.inv, [item.clave]: (p.inv[item.clave] || 0) + n } });
  return { item, n, coste };
}

// Usa un artículo del inventario. Devuelve { item, mensaje } o { error }.
function usar(groupJid, jid, item) {
  const p = perfil(groupJid, jid);
  if (!p.inv[item.clave]) return { error: `No tienes ningún ${item.nombre}.` };
  if (item.clave === 'amuleto') return { error: 'El Amuleto de la suerte es coleccionable y no se puede usar.' };
  if (item.clave === 'ganzua' && p.ganzuaActiva) return { error: 'Ya tienes una ganzúa activa para tu próximo robo.' };

  const inv = { ...p.inv, [item.clave]: p.inv[item.clave] - 1 };
  if (item.clave === 'escudo') {
    if (p.escudoActivo) return { error: 'Ya tienes un escudo activo.' };
    guardarPerfil(groupJid, jid, { inv, escudoActivo: true });
    return { item, mensaje: 'Escudo activado: bloqueará el próximo robo exitoso contra ti.' };
  }
  guardarPerfil(groupJid, jid, { inv, ganzuaActiva: true });
  return { item, mensaje: 'Ganzúa lista: tu próximo robo tiene más probabilidad de éxito.' };
}

// Top de usuarios del grupo por cartera + banco
function ranking(groupJid, limite = 10) {
  return Object.entries(grupo(groupJid).usuarios)
    .map(([num, u]) => ({ num, nombre: u.nombre, total: (u.wallet || 0) + (u.bank || 0) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, limite);
}

module.exports = {
  activa, setActiva, perfil, nombreEnGrupo, guardarPerfil, ingresar: (g, j, n) => guardarPerfil(g, j, { wallet: perfil(g, j).wallet + n }),
  restante, formatoTiempo, aleatorio, cantidad, depositar, retirar, transferir, robar,
  reclamarDiario, reclamarSemanal, reclamarPeriodo, buscarArticulo, comprar, usar, ranking, TIENDA,
  TRABAJO_MS, MENDIGAR_MS, CRIMEN_MS, ARRIESGADO_MS, ROBO_MS, SEMANA_MS, MES_MS,
  MENDIGAR_MIN, MENDIGAR_MAX, montoRiesgo, MENSUAL_MONEDAS, ROBO_MINIMO,
};
