const U = require('../lib/utils');
const Mutes = require('../lib/mutes');

module.exports = {
  name: 'listowners',
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    }
    const [principal, ...resto] = U.listBotOwners();
    const vips = [...new Set(U.listVips())].filter(n => n !== principal);
    const owners = [...new Set(resto)].filter(n => n !== principal && !vips.includes(n));
    const temporales = U.listTempOwners();

    const bloque = (titulo, filas) => `${titulo}\n${filas.length ? filas.join('\n') : '▸ (ninguno)'}`;
    const secciones = [
      bloque('👑 *Dueña principal:*', principal ? [`▸ ${principal}`] : []),
      bloque('⭐ *VIP:*', vips.map(n => `▸ ${n}`)),
      bloque('🛡️ *Owners:*', owners.map(n => `▸ ${n}`)),
      bloque('⏳ *Owners temporales:*', temporales.map(t => `▸ ${t.num} — ${Mutes.formatoRestante(t.restanteMs)}`)),
    ];
    return reply({ text: `📋 *Lista de dueños del bot*\n\n${secciones.join('\n\n')}` });
  },
};
