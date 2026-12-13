const U = require('../lib/utils');
const NoViewOnce = require('../lib/noviewonce');

// Bloquea que otros usen .s/#s/!s sobre una imagen de ver una vez y borra el sticker resultante
module.exports = {
  name: 'noviewoncesteal',
  run: async ({ groupJid, args, isAdmin, reply }) => {
    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden activar esta opción.' });
    const op = (args[0] || '').toLowerCase();
    if (op !== 'on' && op !== 'off') {
      const estado = NoViewOnce.estaActivo(groupJid) ? 'activado' : 'desactivado';
      return reply({ text: `Uso: !noviewoncesteal on|off (ahora: ${estado})` });
    }
    NoViewOnce.setActivo(groupJid, op === 'on');
    return reply({ text: op === 'on'
      ? '🔒 Protección activa: solo quien envió la imagen de ver una vez puede hacerle .s/#s/!s.'
      : '🔓 Protección desactivada.' });
  },
};
