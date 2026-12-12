const { consultar, responder } = require('../lib/stellarwa');

module.exports = {
  name: 'horny2',
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const objetivo = getTarget() || senderJid;
    const avatar = await sock.profilePictureUrl(objetivo, 'image').catch(() => null);
    if (!avatar) return reply({ text: '❌ !horny2: no pude obtener la foto de perfil (puede estar oculta).' });

    await reply({ text: '⏳ Generando imagen...' });
    try {
      const resultado = await consultar('/generate/horny', { avatar });
      await responder(reply, resultado);
    } catch (e) {
      console.error('[HORNY2]', e.message);
      await reply({ text: `❌ !horny2 falló: ${e.message}` });
    }
  },
};
