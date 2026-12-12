module.exports = {
  name: 'link',
  aliases: ['linkgrupo', 'enlace'],
  public: true,
  run: async ({ sock, groupJid, reply }) => {
    try {
      const code = await sock.groupInviteCode(groupJid);
      await reply({ text: `https://chat.whatsapp.com/${code}` });
    } catch (e) {
      await reply({ text: '❌ No pude obtener el enlace. ¿El bot es administrador del grupo?' });
    }
  },
};
