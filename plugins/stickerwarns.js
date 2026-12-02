const U = require('../lib/utils');
module.exports = {
  name: 'stickerwarns',
  run: async ({ groupJid, args, isAdmin, reply }) => {
    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden cambiar los avisos de stickers.' });
    const op = (args[0] || '').toLowerCase();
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
