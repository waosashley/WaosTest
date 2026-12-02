const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'itssostupid',
  aliases: ['iss', 'stupid'],
  public: true,
  run: async ({ sock, senderJid, args, getTarget, reply }) => {
    const who = getTarget() || senderJid;
    const avatar = await avatarDe(sock, who);
    const dog = args.join(' ') || 'im+stupid';
    await reply({ image: { url: someRandomApi('its-so-stupid', { avatar, dog }) }, caption: '¡Es muy estúpido!' });
  },
};
