const U = require('../lib/utils');
const S = require('../lib/saw');

const USO = 'Uso: *!saw* crea la partida · *!saw unirme* · *!saw iniciar* (creador) · *!saw stop*';

module.exports = {
  name: 'saw',
  public: true,
  aliases: ['juegomacabro'],
  run: async ({ sock, groupJid, senderJid, isAdmin, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();
    const g = U.activeGames.get(groupJid);

    if (sub === 'stop') {
      if (!g || g.type !== 'saw') return reply({ text: 'No hay partida de Saw activa.' });
      if (g.creator !== senderJid && !isAdmin) return reply({ text: 'Solo el creador o un admin la detiene.' });
      S.detener(groupJid);
      return reply({ text: '🛑 Partida detenida.' });
    }

    if (sub === 'unirme') {
      const r = S.unirse(groupJid, senderJid);
      if (!r.ok) {
        const motivos = { cerrada: 'No hay partida abierta.', dentro: 'Ya estás dentro.', llena: 'La partida ya está llena (2 jugadores).' };
        return reply({ text: motivos[r.motivo] });
      }
      return reply({ text: `🕯️ @${U.userNum(senderJid)} entra en la partida. El creador inicia con *!saw iniciar*.`, mentions: [senderJid] });
    }

    if (sub === 'iniciar') {
      if (!g || g.type !== 'saw' || g.started) return reply({ text: 'No hay partida para iniciar.' });
      if (g.creator !== senderJid) return reply({ text: 'Solo el creador inicia la partida.' });
      if (g.players.length < 2) return reply({ text: 'Hace falta un segundo jugador: *!saw unirme*.' });
      S.iniciar(sock, groupJid);
      return;
    }

    if (sub) return reply({ text: USO });
    const r = S.crear(groupJid, senderJid);
    if (!r.ok) return reply({ text: 'Ya hay un juego activo en el grupo.' });
    return reply({
      text: `🩸 *Saw: el juego de las puertas*\n\nDos jugadores, ${S.VIDAS} vidas cada uno y ${S.RONDAS} rondas.\nCada ronda eliges una de dos puertas. Lo que hay detrás puede quitarte vida… o dártela.\n\nOtro jugador se une con *!saw unirme*.\nEl creador inicia con *!saw iniciar*.`,
      mentions: [senderJid],
    });
  },
};
