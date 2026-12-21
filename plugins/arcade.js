const { sendArcade, listText } = require('@qadeer-xtech/rich/games');
const U = require('../lib/utils');

module.exports = {
  name: 'juegos',
  aliases: ['arcade'],
  run: async ({ sock, msg, groupJid }) => {
    const jid = groupJid || msg.key.remoteJid;
    const prefijo = U.getPrefix();
    await sendArcade(sock, jid, 'all', { prefix: prefijo });
    await sock.sendMessage(jid, { text: listText(prefijo) });
  }
};
