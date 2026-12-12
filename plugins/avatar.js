module.exports = {
  name: 'avatar',
  public: true,
  run: async ({ sock, senderJid, getTarget, reply }) => {
    const objetivo = getTarget() || senderJid;
    const url = await sock.profilePictureUrl(objetivo, 'image').catch(() => null);
    if (!url) return reply({ text: '❌ No pude obtener la foto de perfil (puede estar oculta).' });
    await reply({ text: url });
  },
};
