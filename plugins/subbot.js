const U = require('../lib/utils');
const Subbot = require('../lib/subbot');

// !subbot on/off: enciende o apaga el subbot sin borrar su sesión.
module.exports = {
  name: 'subbot',
  run: async ({ senderJid, senderPn, args, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });
    const accion = (args[0] || '').toLowerCase();

    if (accion === 'off') {
      const cambio = Subbot.apagar();
      return reply({ text: cambio ? '🔴 Subbot apagado.' : 'El subbot ya estaba apagado.' });
    }
    if (accion === 'on') {
      const ok = await Subbot.encender();
      return reply({ text: ok ? '🟢 Subbot encendido.' : '❌ No hay subbot vinculado. Usa !code en privado para vincularlo.' });
    }

    const { vinculado, apagado } = Subbot.estado();
    const estadoTexto = !vinculado ? 'sin vincular' : apagado ? 'apagado' : 'encendido';
    return reply({ text: `Subbot: ${estadoTexto}\nUso: !subbot on | off` });
  },
};
