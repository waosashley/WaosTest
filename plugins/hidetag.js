const { mencionarTodos } = require('./tagall');

module.exports = {
  name: 'hidetag',
  aliases: ['ht'],
  run: async ({ sock, groupJid, isAdmin, args, reply }) => {
    if (!isAdmin) return;
    const mensaje = args.join(' ').trim();
    if (!mensaje) return reply({ text: 'Uso: !hidetag <mensaje>' });
    const jids = await mencionarTodos(sock, groupJid);
    return reply({ text: mensaje, mentions: jids });
  },
};
