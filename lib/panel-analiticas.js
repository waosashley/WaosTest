const fs = require('node:fs');
const os = require('node:os');
const Historial = require('./historial');
const Fish = require('./fishaudio');
const Subbot = require('./subbot');
const U = require('./utils');
const { partesComando } = require('./ruta-comandos');

const DIA_MS = 24 * 60 * 60 * 1000;
const COLOMBIA_MS = 5 * 60 * 60 * 1000; // UTC-5 todo el año, igual que los horarios
const MAX_FALLOS = 20;
const TOP = 10;

const inicio = Date.now();
let totalFallos = 0;
const fallos = []; // los últimos, del más nuevo al más viejo

function anotarFallo(comando, error) {
  totalFallos++;
  fallos.unshift({ c: comando, t: Date.now(), m: String(error?.message || error).slice(0, 160) });
  fallos.length = Math.min(fallos.length, MAX_FALLOS);
}

const conectado = sock => !!sock?.ws?.isOpen;

function estado(sock) {
  const { vinculado, apagado } = Subbot.estado();
  const disco = fs.statfsSync(U.DATA_DIR);
  return {
    inicio, ahora: Date.now(), bot: conectado(sock),
    subbot: !vinculado ? 'sin vincular' : apagado ? 'apagado' : conectado(Subbot.getSock()) ? 'en línea' : 'reconectando',
    memoria: process.memoryUsage().rss, ram: [os.totalmem() - os.freemem(), os.totalmem()],
    disco: [(disco.blocks - disco.bavail) * disco.bsize, disco.blocks * disco.bsize],
    carga: Math.min(100, Math.round(os.loadavg()[0] / os.cpus().length * 100)),
    claves: { deepseek: !!process.env.DEEPSEEK_API_KEY, fish: Fish.hayClave() },
    totalFallos, fallos,
  };
}

// Actividad de los últimos `dias` días (hoy incluido), sacada de los mensajes de texto del historial.
// `nombres`: { [groupJid]: nombre } de los grupos en los que sigue el bot.
function actividad(plugins, nombres, dias, ahora = Date.now()) {
  const hoy = Math.floor((ahora - COLOMBIA_MS) / DIA_MS);
  const datos = Historial.estadisticas((hoy - dias + 1) * DIA_MS + COLOMBIA_MS, COLOMBIA_MS, U.getPrefix());
  const porDia = new Map(datos.dias.map(d => [d.dia, d.n]));
  const primero = datos.primero == null ? hoy : Math.max(hoy - dias + 1, Math.floor((datos.primero - COLOMBIA_MS) / DIA_MS));
  const usos = new Map();
  for (const t of datos.comandos) {
    const nombre = plugins.get(partesComando(t, U.getPrefix())?.command)?.name;
    if (nombre) usos.set(nombre, (usos.get(nombre) || 0) + 1);
  }
  const horas = Array(24).fill(0);
  for (const h of datos.horas) horas[h.hora] = h.n;
  return {
    dias: Array.from({ length: hoy - primero + 1 }, (_, i) => [(primero + i) * DIA_MS, porDia.get(primero + i) || 0]),
    horas, mensajes: datos.total, bot: datos.bot, personas: datos.personas,
    comandos: [...usos.values()].reduce((a, b) => a + b, 0),
    top: [...usos].sort((a, b) => b[1] - a[1]).slice(0, TOP),
    grupos: datos.grupos.filter(g => nombres[g.grupo]).slice(0, TOP).map(g => [nombres[g.grupo], g.n]),
  };
}

module.exports = { anotarFallo, estado, actividad };
