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

    const agrupar = async nums => {
      const grupos = new Map();
      for (const num of nums) {
        const nombre = await Nombres.obtener(sock, `${num}@s.whatsapp.net`);
        const clave = nombre || `num:${num}`;
        if (!grupos.has(clave)) grupos.set(clave, { nombre, nums: [] });
        grupos.get(clave).nums.push(num);
      }
      return [...grupos.values()].map(({ nombre, nums: ns }) => nombre || ns[0]);
    };
    const enumerar = filas => filas.map((f, i) => `${i + 1}. ${f}`);
    const bloque = (titulo, filas) => `${titulo}\n${filas.length ? enumerar(filas).join('\n') : '(ninguno)'}`;
    const secciones = [
      bloque('👑 *Dueña principal:*', principal ? await agrupar([principal]) : []),
      bloque('⭐ *VIP:*', await agrupar(vips)),
      bloque('🛡️ *Owners:*', await agrupar(owners)),
      bloque('⏳ *Owners temporales:*', await Promise.all(temporales.map(async t => {
        const [nombre] = await agrupar([t.num]);
        return `${nombre} — ${Mutes.formatoRestante(t.restanteMs)}`;
      }))),
    ];
    return reply({ text: `📋 *Lista de dueños del bot*\n\n${secciones.join('\n\n')}` });
  },
};

