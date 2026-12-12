const U = require('../lib/utils');

module.exports = {
  name: 'admins',
  aliases: ['staff'],
  run: async ({ sock, groupJid, args, reply }) => {
    const meta = await sock.groupMetadata(groupJid);
    const admins = meta.participants.filter(p => p.admin);
    if (admins.length === 0) return reply({ text: 'Este grupo no tiene administradores.' });
    const mensaje = args.join(' ').trim();
    const lista = admins.map(p => `👉 @${U.userNum(p.phoneNumber || p.id)}`).join('\n');
    await reply({
      text: `👑 ${meta.subject}\n${mensaje ? mensaje + '\n' : ''}\n${lista}`,
      mentions: admins.map(p => p.id),
    });
  },
};
