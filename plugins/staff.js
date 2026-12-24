const U = require('../lib/utils');
const Roles = require('../lib/roles');

module.exports = {
  name: 'staff',
  run: async ({ sock, senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la dueña, los owners y los VIP pueden ver esta lista.' });
    }
    const secciones = [
      Roles.bloque('👑 *Dueña principal:*', await Roles.filas(sock, U.listarPrincipal().map(num => ({ num })))),
      Roles.bloque('⭐ *Owners:*', await Roles.filas(sock, U.listarRol('owner'))),
      Roles.bloque('🛡️ *VIP:*', await Roles.filas(sock, U.listarRol('vip'))),
    ];
    return reply({ text: `📋 *Staff del bot*\n\n${secciones.join('\n\n')}` });
  },
};
