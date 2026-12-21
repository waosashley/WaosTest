const { sendArcade, listText } = require('@qadeer-xtech/rich/games');

module.exports = {
  name: 'juegos',
  aliases: ['arcade'],
  run: async ({ sock, msg, groupJid }) => {
    const jid = groupJid || msg.key.remoteJid;
    await sendArcade(sock, jid, 'all', { prefix: '.' });
    await sock.sendMessage(jid, { text: listText('.') });
  }
};
