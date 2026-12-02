const U = require('../lib/utils');
const B = require('../lib/buckshot');

const REGLAS = `🔫 *Buckshot Roulette*\n\nJugadores: ${B.MIN_JUGADORES} a ${B.MAX_JUGADORES}. Cada uno tiene 3 ❤️.\nLa escopeta tiene cartuchos vivos (🔴) y de fogueo (🔵).\nEn tu turno escribe *yo* para dispararte o el número del rival.\nDisparar a otro con bala le quita 1 ❤️; dispararte con fogueo repite turno.\nGana el último en pie.`;

module.exports = {
  name: 'buckshot',
  public: true,
  aliases: ['bs'],
  run: async ({ sock, groupJid, senderJid, isAdmin, args, reply }) => {
    const sub = args[0]?.toLowerCase();
    if (sub === 'stop' || sub === 'cancelar') {
      const g = U.activeGames.get(groupJid);
      if (!g || g.type !== 'buckshot') return reply({ text: 'No hay buckshot activo.' });
      if (g.creator !== senderJid && !isAdmin) return reply({ text: 'Solo el creador o un admin lo detiene.' });
      await B.stopGame(sock, groupJid);
      return reply({ text: '🛑 Buckshot detenido.' });
    }
    if (sub === 'unirme' || sub === 'join') {
      const g = U.activeGames.get(groupJid);
      if (!g || g.type !== 'buckshot' || g.started) return reply({ text: 'No hay buckshot abierto.' });
      if (g.players.includes(senderJid)) return reply({ text: 'Ya estás dentro.' });
      if (g.players.length >= B.MAX_JUGADORES) return reply({ text: `Ya hay ${B.MAX_JUGADORES} jugadores.` });
      g.players.push(senderJid);
      return reply({
        text: `✅ @${senderJid.split('@')[0]} se unió (${g.players.length}/${B.MAX_JUGADORES}).\n\nEl creador inicia con *!buckshot iniciar*.`,
        mentions: [senderJid],
      });
    }
    if (sub === 'iniciar' || sub === 'start') {
      const g = U.activeGames.get(groupJid);
      if (!g || g.type !== 'buckshot') return reply({ text: 'No hay buckshot.' });
      if (g.started) return;
      if (g.creator !== senderJid) return reply({ text: 'Solo el creador inicia.' });
      if (g.players.length < B.MIN_JUGADORES) return reply({ text: `Se necesitan al menos ${B.MIN_JUGADORES} jugadores.` });
      await B.startGame(sock, groupJid, g);
      return;
    }
    const r = await B.createGame(sock, groupJid, senderJid);
    if (!r.ok) return reply({ text: 'Ya hay un juego activo en el grupo.' });
    return reply({
      text: `${REGLAS}\n\nCreador: @${senderJid.split('@')[0]}\nOtros jugadores se unen con *!buckshot unirme* (120s).\nEl creador inicia con *!buckshot iniciar*.`,
      mentions: [senderJid],
    });
  },
};
