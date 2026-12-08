const U = require('../lib/utils');
const AL = require('../lib/antilink');

const USO = 'Uso:\n*!antilink on/off*\n*!antilink allow @usuario*\n*!antilink deny @usuario*\n*!antilink ignore list*';

module.exports = {
  name: 'antilink',
  run: async ({ sock, groupJid, args, getTarget, reply }) => {
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'on' || sub === 'off') {
      AL.guardar(groupJid, { enabled: sub === 'on' });
      return reply({ text: sub === 'on' ? '🔗 Antilink activado: se borrarán los enlaces de quienes no estén permitidos.' : '🔓 Antilink desactivado.' });
    }

    if (sub === 'ignore' && (args[1] || '').toLowerCase() === 'list') {
      const numeros = AL.estado(groupJid).allowed;
      if (!numeros.length) return reply({ text: 'ℹ️ Nadie está permitido para enviar enlaces (además de admins y owners).' });
      return reply({ text: `🔗 *Permitidos para enviar enlaces:*\n${numeros.map((n, i) => `${i + 1}. ${n}`).join('\n')}` });
    }

    if (sub === 'allow' || sub === 'deny') {
      const target = getTarget();
      if (!target) return reply({ text: `Uso: !antilink ${sub} @usuario` });
      const jids = await U.jidsDeUsuario(sock, target);
      const numeros = jids.map(U.userNum);
      if (sub === 'allow') {
        AL.permitir(groupJid, numeros);
        return reply({ text: `✅ @${U.userNum(target)} puede enviar enlaces en este grupo.`, mentions: [target] });
      }
      AL.quitar(groupJid, numeros);
      return reply({ text: `🚫 @${U.userNum(target)} ya no puede enviar enlaces en este grupo.`, mentions: [target] });
    }

    const { enabled } = AL.estado(groupJid);
    return reply({ text: `🔗 Antilink: *${enabled ? 'ON' : 'OFF'}*\n\n${USO}` });
  },
};
