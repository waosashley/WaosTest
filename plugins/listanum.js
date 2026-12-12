const U = require('../lib/utils');

// Miembros del grupo cuyo número empieza por el prefijo, sin el bot, admins ni dueños del bot.
async function miembrosPorPrefijo(sock, groupJid, prefijo) {
  const meta = await sock.groupMetadata(groupJid);
  const botNum = U.userNum(sock.user?.id);
  return meta.participants.filter(p => {
    const numero = U.userNum(p.phoneNumber || p.id);
    return numero.startsWith(prefijo)
      && numero !== botNum
      && !p.admin
      && !U.isBotOwner(p.id, p.phoneNumber);
  });
}

function leerPrefijo(args) {
  const prefijo = (args[0] || '').replace(/\+/g, '');
  return /^\d+$/.test(prefijo) ? prefijo : null;
}

module.exports = {
  name: 'listanum',
  aliases: ['listnum'],
  run: async ({ sock, groupJid, args, reply }) => {
    const prefijo = leerPrefijo(args);
    if (!prefijo) return reply({ text: 'Uso: !listanum <prefijo> (ej. !listanum 52)' });
    const miembros = await miembrosPorPrefijo(sock, groupJid, prefijo);
    if (miembros.length === 0) return reply({ text: `No hay miembros con el prefijo +${prefijo}.` });
    const lista = miembros.map(p => `⭔ @${U.userNum(p.phoneNumber || p.id)}`).join('\n');
    await reply({ text: `📋 Miembros con prefijo +${prefijo} (${miembros.length}):\n\n${lista}`, mentions: miembros.map(p => p.id) });
  },
};

module.exports.miembrosPorPrefijo = miembrosPorPrefijo;
module.exports.leerPrefijo = leerPrefijo;
