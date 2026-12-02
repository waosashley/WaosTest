const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'hornycard',
  aliases: ['hornylicense'],
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const who = getTarget() || senderJid;
    const avatar = await avatarDe(sock, who);
    await reply({ image: { url: someRandomApi('horny', { avatar }) }, caption: '*TÚ ESTÁS HORNY 🥵🔥*' });
  },
};
