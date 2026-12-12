const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'gay',
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const who = getTarget() || senderJid;
    const avatar = await avatarDe(sock, who);
    await reply({ image: { url: someRandomApi('gay', { avatar }) }, caption: '🏳️‍🌈 ¡Está listo!' });
  },
};
