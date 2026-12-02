const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'ytcomment',
  public: true,
  run: async ({ sock, msg, senderJid, args, reply }) => {
    const comment = args.join(' ').trim();
    if (!comment) return reply({ text: 'Uso: !ytcomment <comentario>' });
    const avatar = await avatarDe(sock, senderJid);
    const username = msg.pushName || 'Usuario';
    await reply({
      image: { url: someRandomApi('youtube-comment', { avatar, comment, username }) },
      caption: '*¡HAS COMENTADO EN YOUTUBE!* 📺',
    });
  },
};
