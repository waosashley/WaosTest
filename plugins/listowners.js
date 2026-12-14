const U = require('../lib/utils');
const Mutes = require('../lib/mutes');
const Nombres = require('../lib/nombres');

module.exports = {
  name: 'listowners',
  run: async ({ sock, senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    }
    const [principal, ...resto] = U.listBotOwners();
    const vips = [...new Set(U.listVips())].filter(n => n !== principal);
    const owners = [...new Set(resto)].filter(n => n !== principal && !vips.includes(n));
    const temporales = U.listTempOwners();

    const etiqueta = async num => {
      const nombre = await Nombres.obtener(sock, `${num}@s.whatsapp.net`);
      return nombre ? `▸ ${nombre} (${num})` : `▸ ${num}`;
    };
    const bloque = (titulo, filas) => `${titulo}\n${filas.length ? filas.join('\n') : '▸ (ninguno)'}`;
    const secciones = [
      bloque('👑 *Dueña principal:*', principal ? [await etiqueta(principal)] : []),
      bloque('⭐ *VIP:*', await Promise.all(vips.map(etiqueta))),
      bloque('🛡️ *Owners:*', await Promise.all(owners.map(etiqueta))),
      bloque('⏳ *Owners temporales:*', await Promise.all(temporales.map(async t => `${await etiqueta(t.num)} — ${Mutes.formatoRestante(t.restanteMs)}`))),
    ];
    return reply({ text: `📋 *Lista de dueños del bot*\n\n${secciones.join('\n\n')}` });
  },
};

