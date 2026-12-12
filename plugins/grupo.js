const ACCIONES = {
  abrir: 'not_announcement', open: 'not_announcement',
  cerrar: 'announcement', close: 'announcement',
};

module.exports = {
  name: 'grupo',
  aliases: ['group'],
  run: async ({ sock, groupJid, args, reply }) => {
    const accion = ACCIONES[(args[0] || '').toLowerCase()];
    if (!accion) return reply({ text: 'Uso: !grupo abrir | !grupo cerrar\n(abrir: todos escriben · cerrar: solo admins)' });
    try {
      await sock.groupSettingUpdate(groupJid, accion);
      await reply({ text: accion === 'announcement' ? '🔒 Grupo cerrado: solo los admins pueden escribir.' : '🔓 Grupo abierto: todos pueden escribir.' });
    } catch (e) {
      await reply({ text: '❌ No pude cambiar la configuración. ¿El bot es administrador del grupo?' });
    }
  },
};
