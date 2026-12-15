const U = require('../lib/utils');

// Expulsa a un usuario de la comunidad (y de todos sus grupos). Solo expulsa cuando un admin lo ordena.
module.exports = {
  name: 'kickc',
  run: async ({ sock, groupJid, senderJid, isAdmin, getTarget, reply }) => {
    if (!isAdmin) return;
    const target = getTarget();
    if (!target) return reply({ text: 'Uso: !kickc @usuario (desde un grupo de la comunidad)' });
    if (target === senderJid) return;

    let meta;
    try { meta = await sock.groupMetadata(groupJid); }
    catch (e) { return reply({ text: '❌ No pude leer el grupo.' }); }
    const comunidad = meta.linkedParent || (meta.isCommunity ? groupJid : null);
    if (!comunidad) return reply({ text: '❌ Este grupo no pertenece a una comunidad.' });

    // Nunca se expulsa a owners ni VIP (el filtro de groupParticipantsUpdate no cubre a comunidades)
    const participante = meta.participants.find(p => p.id === target || p.lid === target);
    if (U.isBotOwner(target, participante?.id, participante?.lid, participante?.phoneNumber)) {
      return reply({ text: '🔒 No se puede expulsar a una owner o VIP del bot.' });
    }

    try {
      await sock.communityParticipantsUpdate(comunidad, [target], 'remove');
      return reply({ text: `🚪 @${U.userNum(target)} fue expulsado de la comunidad.`, mentions: [target] });
    } catch (e) {
      console.error('[KICKC]', e.message);
      if (!participante) {
        return reply({ text: `🚫 @${U.userNum(target)} ya no está en la comunidad.`, mentions: [target] });
      }
      return reply({ text: `❌ No pude expulsarlo de la comunidad. (${e.message})`, mentions: [target] });
    }
  },
};
