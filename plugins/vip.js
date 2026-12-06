const U = require('../lib/utils');

// Subcomandos: !vip add @usuario | !vip remove @usuario | !vip list
// Las VIP tienen los mismos privilegios que la dueña principal (pueden usar todos sus comandos, incluido !vip).
const USO = 'Uso: !vip add @usuario | !vip remove @usuario | !vip list';

module.exports = {
  name: 'vip',
  run: async ({ sock, senderJid, senderPn, args, getTarget, reply }) => {
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'list') {
      if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
      const vips = U.listVips();
      if (!vips.length) return reply({ text: 'ℹ️ No hay VIP.' });
      return reply({ text: `⭐ *VIP del bot:*\n${vips.map(n => `▸ ${n}`).join('\n')}` });
    }

    if (sub !== 'add' && sub !== 'remove') return reply({ text: USO });
    if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal (o una VIP) puede dar o quitar VIP.' });

    const target = getTarget();
    if (!target) return reply({ text: USO });

    if (sub === 'add') {
      if (U.esPrincipalReal(target)) return reply({ text: 'ℹ️ Esa persona ya es la dueña principal.' });
      U.addVip(...(await U.jidsDeUsuario(sock, target)));
      return reply({ text: `⭐ @${U.userNum(target)} ahora es VIP con los privilegios de la dueña.`, mentions: [target] });
    }

    if (U.esPrincipalReal(target)) return reply({ text: '❌ No se puede quitar a la dueña principal.' });
    U.removeVip(...(await U.jidsDeUsuario(sock, target)));
    return reply({ text: `✅ @${U.userNum(target)} ya no es VIP.`, mentions: [target] });
  },
};

