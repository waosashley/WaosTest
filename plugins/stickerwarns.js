const U = require('../lib/utils');
module.exports = {
  name: 'stickerwarns',
  run: async ({ groupJid, senderJid, senderPn, args, getTarget, isAdmin, reply }) => {
    const objetivo = getTarget();
    const op = (args.find(a => !a.startsWith('@')) || '').toLowerCase();

    // !stickerwarns @usuario on|off (global): solo owners. "on" quita la exención de owner/admin para ese usuario.
    if (objetivo) {
      if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden cambiar la protección de un usuario.' });
      if (op !== 'on' && op !== 'off') return reply({ text: 'Uso: !stickerwarns @usuario on|off' });
      const num = U.userNum(objetivo);
      if (op === 'on') U.stickerSinProteccion[num] = true;
      else delete U.stickerSinProteccion[num];
      U.saveJSON('stickerSinProteccion.json', U.stickerSinProteccion);
      return reply({ text: op === 'on'
        ? `🔓 @${num} ya no tiene protección: sus stickers baneados se borran y reciben #warn en todos los grupos.`
        : `🔒 @${num} vuelve a tener la protección de owner/admin.`,
      mentions: [objetivo] });
    }

    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden cambiar los avisos de stickers.' });
    if (!op) {
      const estado = U.stickerWarnsOff[groupJid] ? 'desactivados' : 'activados';
      return reply({ text: `Avisos por stickers baneados: ${estado}.\nUso: !stickerwarns on|off` });
    }
    if (op !== 'on' && op !== 'off') return reply({ text: 'Uso: !stickerwarns on|off' });
    if (op === 'off') U.stickerWarnsOff[groupJid] = true;
    else delete U.stickerWarnsOff[groupJid];
    U.saveJSON('stickerWarnsOff.json', U.stickerWarnsOff);
    return reply({ text: op === 'off' ? '🔕 Avisos desactivados: los stickers baneados se borrarán sin #warn.' : '🔔 Avisos activados.' });
  },
};
