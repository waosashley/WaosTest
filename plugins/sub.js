const U = require('../lib/utils');
const SU = require('../lib/subusuarios');

// Solo la dueña (y owners) gestionan quién puede usar los comandos del subbot. Es global.
module.exports = {
  name: 'sub',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, command = 'sub', getTarget, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });
    const accion = (args[0] || 'list').toLowerCase();
    const uso = U.aPrefijo(`Uso: !${command} add @usuario · !${command} del @usuario · !${command} list`);

    if (accion === 'list' || accion === 'lista') {
      const lista = SU.cargar();
      if (!lista.length) return reply({ text: '📭 Nadie más puede usar el subbot.' });
      return reply({ text: `🤖 Usuarios del subbot (${lista.length}):\n${lista.map(n => `• ${n}`).join('\n')}` });
    }

    if (accion === 'add' || accion === 'del') {
      // En privado, sin respuesta ni mención, el objetivo es la otra persona del chat
      const enPrivado = !groupJid.endsWith('@g.us');
      const target = getTarget() || (enPrivado ? (msg.key.remoteJidAlt || groupJid) : null);
      if (!target) return reply({ text: `${uso}\nTambién puedes responder al mensaje del usuario.` });
      const numeros = (await U.jidsDeUsuario(sock, target)).map(j => U.userNum(j)).filter(Boolean);
      if (accion === 'add') {
        SU.agregar(numeros);
        return reply({ text: `✅ @${U.userNum(target)} ya puede usar los comandos del subbot.`, mentions: [target] });
      }
      SU.quitar(numeros);
      return reply({ text: `✅ @${U.userNum(target)} ya no puede usar los comandos del subbot.`, mentions: [target] });
    }

    return reply({ text: uso });
  },
};
