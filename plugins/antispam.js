const AS = require('../lib/antispam');

const USO = 'Uso:\n*!antispam on/off*';

module.exports = {
  name: 'antispam',
  run: async ({ groupJid, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'on' || sub === 'off') {
      AS.guardar(groupJid, sub === 'on');
      return reply({ text: sub === 'on'
        ? '🛡️ Antispam activado: detecta mensajes repetidos o alternados (texto, sticker, imagen, audio, enlace…), incluso con letras o números cambiados. Avisa al 5º repetido y expulsa al 10º.'
        : '🔓 Antispam desactivado.' });
    }

    const { enabled } = AS.estado(groupJid);
    return reply({ text: `🛡️ Antispam: *${enabled ? 'ON' : 'OFF'}*\n\n${USO}` });
  },
};
