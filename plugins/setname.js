module.exports = {
  name: 'setname',
  run: async ({ sock, groupJid, args, reply }) => {
    const nombre = args.join(' ').trim();
    if (!nombre) return reply({ text: 'Uso: !setname <nuevo nombre del grupo>' });
    try {
      await sock.groupUpdateSubject(groupJid, nombre);
    } catch (e) {
      await reply({ text: '❌ No pude cambiar el nombre. ¿El bot es administrador del grupo?' });
    }
  },
};
