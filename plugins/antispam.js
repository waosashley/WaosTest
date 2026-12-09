const AS = require('../lib/antispam');

const USO = 'Uso:\n*!antispam on/off*';

module.exports = {
  name: 'antispam',
  run: async ({ groupJid, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'on' || sub === 'off') {
      AS.guardar(groupJid, sub === 'on');
      return reply({ text: sub === 'on'
        ? '🛡️ Antispam activado: se avisará a quien repita el mismo mensaje 5 veces y se expulsará a las 10.'
        : '🔓 Antispam desactivado.' });
    }

    const { enabled } = AS.estado(groupJid);
    return reply({ text: `🛡️ Antispam: *${enabled ? 'ON' : 'OFF'}*\n\n${USO}` });
  },
};
