const U = require('../lib/utils');

// Menciona a todos sin mostrar la lista. Con !tagall la lista aparece en el texto.
async function mencionarTodos(sock, groupJid) {
  const meta = await sock.groupMetadata(groupJid);
  return meta.participants.map(p => p.id);
}

module.exports = {
  name: 'tagall',
  aliases: ['todos'],
  run: async ({ sock, groupJid, isAdmin, args, reply }) => {
    if (!isAdmin) return;
    const mensaje = args.join(' ').trim();
    const jids = await mencionarTodos(sock, groupJid);
    const lista = jids.map(j => `@${U.userNum(j)}`).join(' ');
    return reply({ text: `📢 ${mensaje ? mensaje + '\n\n' : ''}${lista}`, mentions: jids });
  },
};

module.exports.mencionarTodos = mencionarTodos;
