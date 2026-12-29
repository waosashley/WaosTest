const os = require('os');
const U = require('../lib/utils');
const Procesos = require('../lib/procesos');

const INTERVALO = 3000;
const DURACION_MAX = 10 * 60 * 1000;
// groupJid -> { timer, key }: un monitor activo por grupo
const monitores = new Map();

const barra = p => {
  if (p.progreso === null) return '⏳ en curso';
  const llenos = Math.round(p.progreso / 10);
  return `${'▰'.repeat(llenos)}${'▱'.repeat(10 - llenos)} ${p.progreso}%`;
};
const segundos = p => Math.round((Date.now() - p.inicio) / 1000);

// CPU del bot desde la última lectura, como porcentaje de todos los núcleos
let ultimaCpu = process.cpuUsage();
let ultimoT = process.hrtime.bigint();
function cpuBot() {
  const delta = process.cpuUsage(ultimaCpu);
  const t = process.hrtime.bigint();
  const ms = Number(t - ultimoT) / 1e6;
  ultimaCpu = process.cpuUsage();
  ultimoT = t;
  if (ms <= 0) return 0;
  return Math.min(100, ((delta.user + delta.system) / 1000 / ms / os.cpus().length) * 100);
}

function recursos() {
  const gb = bytes => (bytes / 1073741824).toFixed(1);
  const usadaSistema = os.totalmem() - os.freemem();
  return `🖥️ CPU bot: ${cpuBot().toFixed(1)}% · carga ${os.loadavg()[0].toFixed(2)} (${os.cpus().length} núcleos)\n` +
    `💾 RAM bot: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB · sistema: ${gb(usadaSistema)}/${gb(os.totalmem())} GB`;
}

function cuerpo(lista) {
  const cabecera = `⚙️ *Procesos activos*\n\n${recursos()}\n\n`;
  if (!lista.length) return cabecera + 'No hay procesos en curso.';
  return cabecera + lista.map(p =>
    `• *${p.tipo}* (#${p.id})\n  ${barra(p)}\n  ${p.detalle || 'en curso'} · ${segundos(p)}s`).join('\n\n');
}

function detenerMonitor(groupJid) {
  const m = monitores.get(groupJid);
  if (!m) return null;
  clearInterval(m.timer);
  monitores.delete(groupJid);
  return m;
}

// Envía el mensaje de procesos y lo edita cada 3 s hasta que se detenga o pasen 10 min
async function abrirMonitor(sock, groupJid) {
  detenerMonitor(groupJid);
  const enviado = await sock.sendMessage(groupJid, { text: cuerpo(Procesos.listar()) });
  const key = enviado?.key;
  if (!key) return;
  const inicio = Date.now();
  const timer = setInterval(async () => {
    if (Date.now() - inicio > DURACION_MAX) {
      detenerMonitor(groupJid);
      await sock.sendMessage(groupJid, { text: '⏱️ Monitor de procesos cerrado (10 min). Usa *!procesos* para volver a abrirlo.', edit: key })
        .catch(e => console.error('[PROCESOS] cierre', e.message));
      return;
    }
    await sock.sendMessage(groupJid, { text: cuerpo(Procesos.listar()), edit: key })
      .catch(e => { console.error('[PROCESOS] actualización', e.message); detenerMonitor(groupJid); });
  }, INTERVALO);
  monitores.set(groupJid, { timer, key });
}

module.exports = {
  name: 'procesos',
  public: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden ver los procesos.' });

    const accion = (args[0] || '').toLowerCase();
    if (accion === 'stop') {
      const m = detenerMonitor(groupJid);
      if (!m) return reply({ text: 'No hay un monitor de procesos activo aquí.' });
      return sock.sendMessage(groupJid, { text: '⏹ Monitor de procesos detenido.', edit: m.key });
    }
    if (accion === 'killall') {
      const n = Procesos.cancelarTodos();
      return reply({ text: n ? `⏹ Deteniendo ${n} proceso(s).` : 'No hay procesos activos.' });
    }
    return abrirMonitor(sock, groupJid);
  },
};
