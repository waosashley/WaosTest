const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'pixel',
  aliases: ['pixelar', 'difuminar'],
  public: true,
  run: async ({ sock, senderJid, msg, args, reply }) => {
    const avatar = await avatarDe(sock, senderJid);
    const comment = args.join(' ');
    const username = msg.pushName || 'Usuario';
    await reply({
      image: { url: someRandomApi('pixelate', { avatar, comment, username }) },
      caption: '🌀 *¡AQUÍ ESTÁ LA IMAGEN PIXELADA!*',
    });
  },
};
