const { avatarDe, someRandomApi } = require('../lib/maker');

module.exports = {
  name: 'blur',
  aliases: ['difuminar2'],
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const who = getTarget() || senderJid;
    const avatar = await avatarDe(sock, who);
    await reply({ image: { url: someRandomApi('blur', { avatar }) }, caption: '✨ ¡Está listo!' });
  },
};
