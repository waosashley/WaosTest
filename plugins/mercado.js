const E = require('../lib/economy');
const M = require('../lib/mercado');

const onOff = texto => {
  const v = (texto || '').toLowerCase();
  return v === 'on' ? true : v === 'off' ? false : null;
};

module.exports = {
  name: 'mercado',
  public: true,
  aliases: ['bolsa'],
  run: async ({ sock, groupJid, senderJid, isOwner, args, reply }) => {
    if ((args[0] || '').toLowerCase() === 'test') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner puede usar el modo test del mercado.' });
      const on = onOff(args[1]);
      if (on === null) return reply({ text: 'Uso: *!mercado test on/off*' });
      M.setModoTest(senderJid, on);
      return reply({ text: on
        ? '🧪 Modo test del mercado activado: la owner no tiene esperas al vender ni transferir.'
        : '✅ Modo test del mercado desactivado.' });
    }
    if (!E.activa(groupJid)) return;
    if ((args[0] || '').toLowerCase() === 'tutorial') return reply({ text: M.tutorial() });
    await M.refrescarMiembros(sock, groupJid);
    return reply({ text: M.resumenGrupo(groupJid) });
  },
};
