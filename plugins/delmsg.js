const U = require('../lib/utils');
const Mutes = require('../lib/mutes');
const Recientes = require('../lib/recientes');
const PAUSA_MS = 300;

module.exports = {
  name: 'delmsg',
  aliases: ['borrarmsg', 'borrarmensajes'],
  run: async ({ sock, groupJid, senderJid, senderPn, getTarget, args, reply }) => {
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !delmsg @usuario [duración] (ej. !delmsg @usuario 1h)' });
    if (target === senderJid) return;
    if (!U.esPrincipalReal(senderJid, senderPn) && await U.isSenderAdmin(sock, groupJid, target))
      return reply({ text: 'No puedo borrar mensajes de un administrador.' });

    const durToken = args.find(a => /^\d+[smhd]$/i.test(a));
    const ms = durToken ? Mutes.parseDuracion(durToken) : null;
    const keys = Recientes.obtener(groupJid, target, ms);
    if (keys.length === 0) return reply({ text: 'No hay mensajes recientes de ese usuario para borrar.', mentions: [target] });

    let borrados = 0;
    for (const key of keys) {
      try {
        await sock.sendMessage(groupJid, { delete: key });
        borrados++;
      } catch (e) { console.error('[DELMSG]', e.message); }
      await U.sleep(PAUSA_MS);
    }
    Recientes.olvidar(groupJid, target, keys);

    const periodo = ms == null ? '' : ` de los últimos ${Mutes.formatoRestante(ms)}`;
    return reply({ text: `🗑️ ${borrados} mensaje(s) de @${target.split('@')[0]} borrados${periodo}.`, mentions: [target] });
  },
};
