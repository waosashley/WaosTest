module.exports = {
  name: 'revoke',
  aliases: ['resetlink'],
  run: async ({ sock, groupJid, reply }) => {
    try {
      const code = await sock.groupRevokeInvite(groupJid);
      await reply({ text: `🔗 Enlace reiniciado. Nuevo enlace: https://chat.whatsapp.com/${code}` });
    } catch (e) {
      await reply({ text: '❌ No pude reiniciar el enlace. ¿El bot es administrador del grupo?' });
    }
  },
};
