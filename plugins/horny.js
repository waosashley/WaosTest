const { consultar } = require('../lib/stellarwa');
const { avatarDe } = require('../lib/maker');

module.exports = {
  name: 'horny',
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const who = getTarget() || senderJid;
    const avatar = await avatarDe(sock, who);
    try {
      const { buffer } = await consultar('/generate/horny', { avatar });
      await reply({ image: buffer, caption: '*TÚ ESTÁS HORNY 🥵🔥*' });
    } catch (e) {
      console.error('[HORNY]', e.message);
      await reply({ text: `❌ No pude generar la imagen: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
