const E = require('../lib/economy');

const MEDALLAS = ['🥇', '🥈', '🥉'];

module.exports = {
  name: 'baltop',
  public: true,
  aliases: ['ranking'],
  run: async ({ groupJid, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: '💤 La economía está desactivada en este grupo.' });
    const top = E.ranking(groupJid);
    if (!top.length) return reply({ text: 'ℹ️ Nadie tiene monedas todavía. Usa !diario o !trabajar.' });
    const lineas = top.map((u, i) => `${MEDALLAS[i] || `${i + 1}.`} ${u.nombre} — ${u.saldo}`);
    return reply({ text: `🏆 *Ranking de monedas*\n${lineas.join('\n')}` });
  },
};
