module.exports = {
  name: 'setdesc',
  run: async ({ sock, groupJid, args, reply }) => {
    const descripcion = args.join(' ').trim();
    if (!descripcion) return reply({ text: 'Uso: !setdesc <nueva descripción del grupo>' });
    try {
      await sock.groupUpdateDescription(groupJid, descripcion);
    } catch (e) {
      await reply({ text: '❌ No pude cambiar la descripción. ¿El bot es administrador del grupo?' });
    }
  },
};
