const U = require('../lib/utils');
const WarnLimit = require('../lib/warnlimit');

module.exports = {
  name: 'warnlimit',
  run: async ({ groupJid, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const op = (args[0] || '').toLowerCase();
    const uso = 'Uso: !warnlimit (número) | !warnlimit off';

    if (!op) {
      const { limite, mod } = WarnLimit.obtener(groupJid);
      return reply({ text: `Límite de expulsión: ${limite ? limite : 'apagado'}\nBot de moderación: ${mod ? 'configurado' : 'sin configurar (usa !setmod @usuario)'}\n${uso}` });
    }
    if (op === 'off') {
      WarnLimit.quitarLimite(groupJid);
      return reply({ text: '🔕 Expulsión por límite de advertencias desactivada.' });
    }
    if (!/^\d+$/.test(op) || Number(op) < 1) return reply({ text: uso });
    if (!WarnLimit.obtener(groupJid).mod) return reply({ text: '❌ Primero configura el bot de moderación con !setmod @usuario' });

    WarnLimit.setLimite(groupJid, Number(op));
    return reply({ text: `✅ Se expulsará al llegar a ${Number(op)} advertencias según el bot de moderación.` });
  },
};
