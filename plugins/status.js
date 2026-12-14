const os = require('os');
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

module.exports = {
  name: 'serverstatus',
  aliases: ['estado'],
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal (o una VIP) puede usar este comando.' });

    const cpuBot = await medirCpuProceso();
    const mem = process.memoryUsage();
    const memTotal = os.totalmem();
    const memLibre = os.freemem();
    const [carga1, carga5, carga15] = os.loadavg().map(n => n.toFixed(2));

    const texto = [
      '🤖 *Estado del bot*',
      `▸ Bot activo: ${formatearTiempo(process.uptime())}`,
      `▸ CPU del bot: ${cpuBot.toFixed(1)}% (de 1 núcleo)`,
      `▸ RAM del bot: ${mb(mem.rss)} (heap ${mb(mem.heapUsed)} / ${mb(mem.heapTotal)})`,
      '',
      '🖥️ *Servidor*',
      `▸ Sistema activo: ${formatearTiempo(os.uptime())}`,
      `▸ Núcleos: ${os.cpus().length}`,
      `▸ Carga (1/5/15 min): ${carga1} / ${carga5} / ${carga15}`,
      `▸ RAM: ${mb(memTotal - memLibre)} usados de ${mb(memTotal)} (${(((memTotal - memLibre) / memTotal) * 100).toFixed(0)}%)`,
      `▸ Node: ${process.version}`,
    ].join('\n');
    return reply({ text: texto });
  },
};
