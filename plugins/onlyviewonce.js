const OnlyViewOnce = require('../lib/onlyviewonce');

// En el grupo, borra toda foto o vídeo que no se envíe como ver una vez
module.exports = {
  name: 'onlyviewonce',
  run: async ({ groupJid, args, isAdmin, reply }) => {
    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden activar esta opción.' });
    const op = (args[0] || '').toLowerCase();
    if (op !== 'on' && op !== 'off') {
      const estado = OnlyViewOnce.estaActivo(groupJid) ? 'activado' : 'desactivado';
      return reply({ text: `Uso: !onlyviewonce on|off (ahora: ${estado})` });
    }
    OnlyViewOnce.setActivo(groupJid, op === 'on');
    return reply({ text: op === 'on'
      ? '👁️ Modo solo ver una vez activo: las fotos y vídeos que no sean de ver una vez se borrarán (excepto la dueña principal).'
      : '🔓 Modo solo ver una vez desactivado.' });
  },
};
