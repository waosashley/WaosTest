// !open y !close: abren o cierran el grupo ya mismo o dentro de un rato.
const U = require('./utils');

const ARCHIVO = 'aperturas.json';
const MAX_MS = 7 * 24 * 60 * 60 * 1000;
const REINTENTO_MS = 15 * 1000;
const MAX_INTENTOS = 4;
const ACCIONES = {
  open: { ajuste: 'not_announcement', hecho: '🔓 Grupo abierto: todos pueden escribir.', futuro: 'se abrirá', nombre: 'la apertura' },
  close: { ajuste: 'announcement', hecho: '🔒 Grupo cerrado: solo los admins pueden escribir.', futuro: 'se cerrará', nombre: 'el cierre' },
};
const UNIDADES = [['d', 86400000, 'día'], ['h', 3600000, 'hora'], ['m', 60000, 'minuto'], ['s', 1000, 'segundo']];

// [{ groupJid, accion: 'open'|'close', at }]: como mucho una de cada acción por grupo.
const guardadas = U.loadJSON(ARCHIVO, []);
let pendientes = Array.isArray(guardadas) ? guardadas : [];
const fallos = new Map(); // pendiente -> { intentos, proximo }
let sock = null;
let timer = null;
let ocupado = false;

const guardar = () => U.saveJSON(ARCHIVO, pendientes);

// "1m", "1h30m" o "1h 30m" en milisegundos; null si no es válido.
function parseTiempo(texto) {
  const t = texto.toLowerCase().replace(/\s+/g, '');
  const m = /^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (!t || !m) return null;
  return UNIDADES.reduce((total, [, ms], i) => total + Number(m[i + 1] || 0) * ms, 0) || null;
}

function formatear(ms) {
  let resto = Math.max(1000, Math.ceil(ms / 1000) * 1000);
  const partes = [];
  for (const [, valor, nombre] of UNIDADES) {
    const n = Math.floor(resto / valor);
    resto %= valor;
    if (n) partes.push(`${n} ${nombre}${n === 1 ? '' : 's'}`);
  }
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0];
}

const buscar = (groupJid, accion) => pendientes.find(p => p.groupJid === groupJid && p.accion === accion);

function cancelar(groupJid, accion) {
  const p = buscar(groupJid, accion);
  if (!p) return false;
  pendientes = pendientes.filter(x => x !== p);
  fallos.delete(p);
  guardar();
  return true;
}

function programar(groupJid, accion, ms) {
  cancelar(groupJid, accion);
  pendientes.push({ groupJid, accion, at: Date.now() + ms });
  guardar();
}

async function ejecutar(p, conexion) {
  const { ajuste, hecho, nombre } = ACCIONES[p.accion];
  let texto = hecho;
  try {
    await conexion.groupSettingUpdate(p.groupJid, ajuste);
  } catch (e) {
    if (conexion !== sock || !pendientes.includes(p)) return; // se cortó la conexión: se repite al volver
    console.error('[APERTURA]', e.message);
    const intentos = (fallos.get(p)?.intentos || 0) + 1;
    if (intentos < MAX_INTENTOS) { fallos.set(p, { intentos, proximo: Date.now() + REINTENTO_MS }); return; }
    texto = `❌ No pude hacer ${nombre} del grupo. ¿El bot es administrador?`;
  }
  pendientes = pendientes.filter(x => x !== p);
  fallos.delete(p);
  guardar();
  await conexion.sendMessage(p.groupJid, { text: texto }).catch(e => console.error('[APERTURA]', e.message));
}

// De una en una y por orden de hora, para que tras un corte el grupo quede como debía.
async function tick() {
  if (!sock || ocupado) return;
  ocupado = true;
  try {
    const ahora = Date.now();
    const listas = pendientes.filter(p => p.at <= ahora && !(fallos.get(p)?.proximo > ahora)).sort((a, b) => a.at - b.at);
    for (const p of listas) if (sock && pendientes.includes(p)) await ejecutar(p, sock);
  } finally {
    ocupado = false;
  }
}

function attach(nuevo) {
  sock = nuevo;
  if (!timer) timer = setInterval(() => tick().catch(e => console.error('[APERTURA]', e.message)), 1000);
}

function detach() {
  sock = null;
}

function comando(accion) {
  const { ajuste, hecho, futuro, nombre } = ACCIONES[accion];
  const otra = accion === 'open' ? 'close' : 'open';
  return {
    name: accion,
    run: async ({ sock: conexion, groupJid, args, reply, subbot }) => {
      const texto = args.join(' ').trim();
      if (/^cancel(ar)?$/i.test(texto)) {
        return reply({ text: cancelar(groupJid, accion) ? `✅ Cancelé ${nombre} del grupo.` : `ℹ️ No había nada que cancelar: ${nombre} no tiene hora puesta.` });
      }
      if (texto) {
        const ms = parseTiempo(texto);
        if (!ms) {
          return reply({ text: U.aPrefijo(`Uso: *!${accion}* (ahora mismo) o *!${accion} <tiempo>*\nEjemplos: *!${accion} 30s*, *!${accion} 1m*, *!${accion} 1h30m*, *!${accion} 1d*\nPara anularlo: *!${accion} cancelar*`) });
        }
        if (ms > MAX_MS) return reply({ text: '⚠️ El máximo es 7 días.' });
        // El subbot solo atiende grupos donde no está el bot principal, que es quien cumple los tiempos.
        if (subbot) return reply({ text: '⚠️ Los tiempos solo funcionan en grupos donde está el bot principal.' });
        programar(groupJid, accion, ms);
        return reply({ text: U.aPrefijo(`⏳ El grupo ${futuro} en *${formatear(ms)}*.\nPara anularlo: *!${accion} cancelar*`) });
      }
      try {
        await conexion.groupSettingUpdate(groupJid, ajuste);
      } catch (e) {
        return reply({ text: '❌ No pude cambiar la configuración. ¿El bot es administrador del grupo?' });
      }
      cancelar(groupJid, accion);
      const sigue = buscar(groupJid, otra);
      return reply({ text: hecho + (sigue ? U.aPrefijo(`\n⏳ Sigue en pie: ${ACCIONES[otra].futuro} en ${formatear(sigue.at - Date.now())} (*!${otra} cancelar* para anularlo).`) : '') });
    },
  };
}

// Lo que está programado en un grupo: { open: ms, close: ms }
const programadas = groupJid => Object.fromEntries(pendientes.filter(p => p.groupJid === groupJid).map(p => [p.accion, p.at]));

module.exports = { MAX_MS, programar, cancelar, programadas, comando, parseTiempo, formatear, attach, detach, tick };
