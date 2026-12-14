const E = require('../lib/economy');

module.exports = {
  name: 'lb',
  public: true,
  aliases: ['top'],
  run: async ({ groupJid, reply }) => {
    if (!E.activa(groupJid)) return;
    const medallas = ['🥇', '🥈', '🥉'];
    const lista = E.ranking(groupJid);
    if (!lista.length) return reply({ text: '📊 Todavía nadie tiene monedas en este grupo.' });
    const lineas = lista.map((u, i) => `${medallas[i] || `${i + 1}.`} ${u.nombre}: *${u.total}* monedas`);
    return reply({ text: `🏆 *Top de monedas (cartera + banco)*\n\n${lineas.join('\n')}` });
  },
};
