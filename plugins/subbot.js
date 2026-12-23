const U = require('../lib/utils');
const Subbot = require('../lib/subbot');
const SU = require('../lib/subusuarios');
const Sub = require('./sub');

module.exports = {
  name: 'subbot',
  run: async ctx => {
    const { senderJid, senderPn, args, reply } = ctx;
    const accion = (args[0] || '').toLowerCase();

    if (SU.esAccionUsuarios(accion)) return Sub.run({ ...ctx, command: 'subbot' });
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña puede usar este comando.' });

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
    return reply({ text: U.aPrefijo(`Subbot: ${estadoTexto}\nUso: !subbot on | off | add @usuario | del @usuario | list`) });
  },
};
