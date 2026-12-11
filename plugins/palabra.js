const M = require('../lib/minijuegos');

module.exports = {
  name: 'palabra',
  aliases: ['unscramble', 'palabrarevuelta'],
  public: true,
  run: async ({ sock, groupJid, args, reply }) => {
    const sub = args[0]?.toLowerCase();
    if (sub === 'rank' || sub === 'ranking' || sub === 'top') return reply(M.textoRanking(groupJid, 'palabra', '🏆 *Ranking Palabra revuelta*'));
    if (sub === 'stop') {
      const estado = M.terminar(groupJid, 'palabra');
      if (!estado) return reply({ text: 'No hay palabra revuelta activa.' });
      return reply({ text: `🛑 Partida cancelada. La palabra era *${estado.palabra}*.` });
    }
    if (M.activa(groupJid, 'palabra')) return reply({ text: '⏳ Ya hay una partida de palabra revuelta activa.' });
    return M.iniciarPalabra(sock, groupJid);
  },
};
