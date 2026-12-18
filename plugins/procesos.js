const U = require('../lib/utils');
const Procesos = require('../lib/procesos');

// Muestra los trabajos que el bot tiene en curso (descargas de fotogramas, empaquetados de packs, etc.)
module.exports = {
  name: 'procesos',
  public: true,
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden ver los procesos.' });
    const lista = Procesos.listar();
    if (!lista.length) return reply({ text: '✅ No hay procesos activos.' });
    const lineas = lista.map(p => {
      const progreso = p.progreso === null ? '' : ` · ${p.progreso}%`;
      const segundos = Math.round((Date.now() - p.inicio) / 1000);
      const usuario = p.usuario ? ` · usuario ${U.userNum(p.usuario)}` : '';
      return `• *${p.tipo}* (#${p.id})${progreso}\n  ${p.detalle || 'en curso'} · ${segundos}s${usuario}`;
    });
    return reply({ text: `⚙️ *Procesos activos (${lista.length})*\n\n${lineas.join('\n')}` });
  },
};
