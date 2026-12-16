const NsfwDetector = require('../lib/nsfwdetector');

// En el grupo, borra fotos, stickers, GIFs y vídeos +18 detectados por la API (admins; apagado por defecto)
module.exports = {
  name: 'nsfwdetector',
  run: async ({ groupJid, args, isAdmin, reply }) => {
    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden activar esta opción.' });
    const op = (args[0] || '').toLowerCase();
    if (op !== 'on' && op !== 'off') {
      const estado = NsfwDetector.estaActivo(groupJid) ? 'activado' : 'desactivado';
      return reply({ text: `Uso: !nsfwdetector on|off (ahora: ${estado})` });
    }
    NsfwDetector.setActivo(groupJid, op === 'on');
    return reply({ text: op === 'on'
      ? '🔞 Detector +18 activo: las fotos, stickers, GIFs y vídeos +18 se borrarán (excepto admins y owners).'
      : '🔓 Detector +18 desactivado.' });
  },
};
