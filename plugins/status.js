const os = require('os');
const fs = require('fs');
const { execFile } = require('child_process');
const U = require('../lib/utils');

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(0)} MB`;

function formatearTiempo(segundos) {
  const d = Math.floor(segundos / 86400);
  const h = Math.floor((segundos % 86400) / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, `${m}m`].filter(Boolean).join(' ');
}

// Porcentaje de CPU del proceso del bot medido durante 1 segundo
function medirCpuProceso() {
  return new Promise((resolve) => {
    const inicio = process.cpuUsage();
    const t0 = process.hrtime.bigint();
    setTimeout(() => {
      const cpu = process.cpuUsage(inicio);
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      resolve(((cpu.user + cpu.system) / 1000 / ms) * 100);
    }, 1000);
  });
}

function ejecutar(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 5000 }, (err, out) => resolve(err ? null : out.trim()));
  });
}

function sistemaOperativo() {
  try {
    const m = /^PRETTY_NAME="?([^"\n]+)"?/m.exec(fs.readFileSync('/etc/os-release', 'utf8'));
    return m ? m[1] : `${os.type()} ${os.release()}`;
  } catch (e) {
    return `${os.type()} ${os.release()}`;
  }
}

function swap() {
  try {
    const leer = (clave) => {
      const m = new RegExp(`^${clave}:\\s+(\\d+)`, 'm').exec(fs.readFileSync('/proc/meminfo', 'utf8'));
      return m ? Number(m[1]) * 1024 : 0;
    };
    const total = leer('SwapTotal');
    const libre = leer('SwapFree');
    return total ? `${mb(total - libre)} usados de ${mb(total)}` : 'sin swap';
  } catch (e) {
    return 'no disponible';
  }
}

function ips() {
  const lista = [];
  for (const [nombre, dirs] of Object.entries(os.networkInterfaces())) {
    for (const d of dirs || []) {
      if (d.family === 'IPv4' && !d.internal) lista.push(`${nombre}: ${d.address}`);
    }
  }
  return lista.length ? lista.join(', ') : 'sin IPv4 externa';
}

async function pm2Resumen() {
  const out = await ejecutar('pm2', ['jlist']);
  if (!out) return 'PM2 no disponible';
  try {
    const procesos = JSON.parse(out);
    if (!procesos.length) return 'sin procesos';
    return procesos.map(p => `${p.name}: ${p.pm2_env?.status || '?'}, ${mb(p.monit?.memory || 0)} RAM, ${p.monit?.cpu ?? 0}% CPU, reinicios ${p.pm2_env?.restart_time ?? 0}`).join('\n  ');
  } catch (e) {
    return 'no se pudo leer PM2';
  }
}

module.exports = {
  name: 'serverstatus',
  run: async ({ senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.esDuenaPrincipal(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la dueña principal (o un owner) puede usar este comando.' });
    }

    const [cpuBot, discos, pm2] = await Promise.all([
      medirCpuProceso(),
      ejecutar('df', ['-h', '-x', 'tmpfs', '-x', 'devtmpfs', '-x', 'overlay', '-x', 'squashfs']),
      pm2Resumen(),
    ]);
    const mem = process.memoryUsage();
    const memTotal = os.totalmem();
    const memLibre = os.freemem();
    const [carga1, carga5, carga15] = os.loadavg().map(n => n.toFixed(2));
    const cpus = os.cpus();

    const texto = [
      '🤖 *Estado del bot*',
      `▸ Bot activo: ${formatearTiempo(process.uptime())}`,
      `▸ CPU del bot: ${cpuBot.toFixed(1)}% (de 1 núcleo)`,
      `▸ RAM del bot: ${mb(mem.rss)} (heap ${mb(mem.heapUsed)} / ${mb(mem.heapTotal)})`,
      `▸ PM2: ${pm2}`,
      '',
      '🖥️ *Servidor*',
      `▸ Host: ${os.hostname()} · ${sistemaOperativo()}`,
      `▸ Kernel: ${os.release()} (${os.arch()})`,
      `▸ Sistema activo: ${formatearTiempo(os.uptime())}`,
      `▸ CPU: ${cpus[0]?.model || 'desconocido'} · ${cpus.length} núcleos · ${Math.round((cpus[0]?.speed || 0))} MHz`,
      `▸ Carga (1/5/15 min): ${carga1} / ${carga5} / ${carga15}`,
      `▸ RAM: ${mb(memTotal - memLibre)} usados de ${mb(memTotal)} (${(((memTotal - memLibre) / memTotal) * 100).toFixed(0)}%)`,
      `▸ Swap: ${swap()}`,
      `▸ Red: ${ips()}`,
      `▸ Node: ${process.version}`,
      '',
      '💽 *Disco*',
      discos ? '```\n' + discos + '\n```' : 'df no disponible',
    ].join('\n');
    return reply({ text: texto });
  },
};

