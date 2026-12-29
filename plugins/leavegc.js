const U = require('../lib/utils');

module.exports = {
  name: 'leavegc',
  aliases: ['out', 'salirdelgrupo'],
  public: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    const destino = args[0] || groupJid;
    if (!destino.endsWith('@g.us')) return reply({ text: 'Uso: !leavegc [id@g.us] (o escríbelo dentro del grupo)' });
    try {
      await sock.groupLeave(destino);
    } catch (e) {
      await reply({ text: `❌ No pude salir del grupo. (${e.message})` });
    }
  },
};
