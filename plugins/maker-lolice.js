const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'lolice',
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const who = getTarget() || senderJid;
    const avatar = await avatarDe(sock, who);
    await reply({ image: { url: someRandomApi('lolice', { avatar }) }, caption: '*¡LLAMEN A LA POLICÍA!! 😱*' });
  },
};
