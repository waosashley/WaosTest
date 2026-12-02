const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'simpcard',
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const who = getTarget() || senderJid;
    const avatar = await avatarDe(sock, who);
    await reply({ image: { url: someRandomApi('simpcard', { avatar }) }, caption: '*¡WTF ERES SIMP* 😆' });
  },
};
