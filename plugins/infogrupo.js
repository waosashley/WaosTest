const U = require('../lib/utils');

module.exports = {
  name: 'infogrupo',
  aliases: ['groupinfo'],
  public: true,
  run: async ({ sock, groupJid, reply }) => {
    const meta = await sock.groupMetadata(groupJid).catch(() => null);
    if (!meta) return reply({ text: '❌ No pude leer la información del grupo.' });
    const admins = meta.participants.filter(p => p.admin).length;
    const creado = meta.creation ? new Date(meta.creation * 1000).toLocaleDateString('es-ES') : 'desconocida';
    const creador = meta.owner ? `@${U.userNum(meta.owner)}` : 'desconocido';
    return reply({
      text: `ℹ️ *${meta.subject}*\n\n▸ Miembros: ${meta.participants.length} (${admins} admins)\n▸ Creado por: ${creador}\n▸ Fecha: ${creado}\n\n${meta.desc || 'Sin descripción.'}`,
      mentions: meta.owner ? [meta.owner] : [],
    });
  },
};
