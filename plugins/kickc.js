const U = require('../lib/utils');
const ComunidadBaneados = require('../lib/comunidadbaneados');

// Expulsa a un usuario de la comunidad (y de todos sus grupos) y lo banea: si vuelve a entrar, se le expulsa al instante.
// Lo usan los admins del grupo. Si ya no está, igualmente queda baneado.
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

    const nums = await ComunidadBaneados.numerosDe(sock, target, participante?.id, participante?.lid, participante?.phoneNumber);
    ComunidadBaneados.banear(comunidad, nums);

    try {
      await sock.communityParticipantsUpdate(comunidad, [target], 'remove');
      return reply({ text: `🚪 @${U.userNum(target)} fue expulsado de la comunidad y quedó baneado.`, mentions: [target] });
    } catch (e) {
      console.error('[KICKC]', e.message);
      if (!participante) {
        return reply({ text: `🚫 @${U.userNum(target)} ya no está en la comunidad. Queda baneado: si vuelve, será expulsado al instante.`, mentions: [target] });
      }
      return reply({ text: `❌ No pude expulsarlo de la comunidad, pero queda baneado. (${e.message})`, mentions: [target] });
    }
  },
};
