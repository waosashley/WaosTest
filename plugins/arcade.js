const { sendArcade, listText } = require('@qadeer-xtech/rich/games');

module.exports = {
  name: 'juegos',
  aliases: ['arcade'],
  public: true,
  run: async ({ sock, msg, groupJid, args }) => {
    const jid = groupJid || msg.key.remoteJid;
    const juego = (args[0] || '').toLowerCase();
    const valido = ['all', 'palabra', 'ahorcado'].includes(juego) ? juego : 'all';
    await sendArcade(sock, jid, valido, { prefix: '.' });
    await sock.sendMessage(jid, { text: listText('.') });
  }
};
