const M = require('../lib/minijuegos');

module.exports = {
  name: 'ahorcado',
  aliases: ['hangman'],
  public: true,
  run: async ({ sock, groupJid, args, reply }) => {
    const sub = args[0]?.toLowerCase();
    if (sub === 'rank' || sub === 'ranking' || sub === 'top') return reply(M.textoRanking(groupJid, 'ahorcado', '🏆 *Ranking Ahorcado*'));
    if (sub === 'stop') {
      const estado = M.terminar(groupJid, 'ahorcado');
      if (!estado) return reply({ text: 'No hay ahorcado activo.' });
      return reply({ text: `🛑 Partida cancelada. La palabra era *${estado.palabra}*.` });
    }
    if (M.activa(groupJid, 'ahorcado')) return reply({ text: '⏳ Ya hay un ahorcado activo en este grupo.' });
    return M.iniciarAhorcado(sock, groupJid);
  },
};
