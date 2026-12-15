const OnlyAdmin = require('../lib/onlyadmin');

// En el grupo, el bot ignora a quien no es admin (la dueña principal siempre puede usarlo)
module.exports = {
  name: 'onlyadmin',
  run: async ({ groupJid, args, isAdmin, reply }) => {
    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden activar esta opción.' });
    const op = (args[0] || '').toLowerCase();
    if (op !== 'on' && op !== 'off') {
      const estado = OnlyAdmin.estaActivo(groupJid) ? 'activado' : 'desactivado';
      return reply({ text: `Uso: !onlyadmin on|off (ahora: ${estado})` });
    }
    OnlyAdmin.setActivo(groupJid, op === 'on');
    return reply({ text: op === 'on'
      ? '🔒 Modo solo admins activo: el bot solo responderá a los admins (y a la dueña principal).'
      : '🔓 Modo solo admins desactivado.' });
  },
};
