const U = require('../lib/utils');

const LINK_REGEX = /chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i;

module.exports = {
  name: 'join',
  public: true,
  run: async ({ sock, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    const codigo = (args.join(' ').match(LINK_REGEX) || [])[1];
    if (!codigo) return reply({ text: 'Uso: !join <enlace de invitación del grupo>' });
    try {
      const grupo = await sock.groupAcceptInvite(codigo);
      await reply({ text: `✅ Me uní al grupo ${grupo || ''}`.trim() });
    } catch (e) {
      await reply({ text: `❌ No pude unirme al grupo. (${e.message})` });
    }
  },
};
