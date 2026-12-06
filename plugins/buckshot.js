const U = require('../lib/utils');
const B = require('../lib/buckshot');

const REGLAS = `🔫 *Buckshot Roulette*\n\nJugadores: ${B.MIN_JUGADORES} a ${B.MAX_JUGADORES}. Cada uno tiene entre 3 y 5 ❤️ (se sortea en cada partida).\nLa escopeta tiene cartuchos vivos (🔴) y de fogueo (🔵).\nEn tu turno escribe *yo* para dispararte o el número del rival.\nDisparar a otro con bala le quita 1 ❤️; dispararte con fogueo repite turno.\nCada ronda recibes objetos: escribe *items* para verlos en privado. Úsalos con su nombre (ej. *sierra*) o número (*usar 2*).\nGana el último en pie.`;

const USO_CONFIG = `⚠️ Uso: *!buckshot* (aleatorio) o *!buckshot <reales> <fogueo>*\nEjemplo: *!buckshot 1 9* (1 viva y 9 de fogueo). Máximo ${B.MAX_CARTUCHOS} cartuchos y al menos 1 viva.`;

// Sin argumentos: aleatorio. Con dos números: cartuchos fijos (reales, fogueo).
function parsearConfig(args) {
  if (args.length === 0) return { ok: true, config: null };
  if (args.length !== 2 || !args.every(a => /^\d+$/.test(a))) return { ok: false };
  const reales = Number(args[0]);
  const fogueo = Number(args[1]);
  if (reales < 1 || reales + fogueo > B.MAX_CARTUCHOS) return { ok: false };
  return { ok: true, config: { reales, fogueo } };
}

module.exports = {
  name: 'buckshot',
  public: true,
  aliases: ['bs', 'buck'],
  run: async ({ sock, groupJid, senderJid, isAdmin, isOwner, args: argsOriginales, msg, reply }) => {
    // "notime" (solo owners y VIP): el lobby no caduca, lo cierra el creador con !buckshot stop
    const sinTiempo = argsOriginales.some(a => a.toLowerCase() === 'notime');
    const args = argsOriginales.filter(a => a.toLowerCase() !== 'notime');
    if (sinTiempo && !isOwner) return reply({ text: '🔒 Solo la dueña y las VIP pueden usar *notime*.' });
    const sub = args[0]?.toLowerCase();
    if (sub === 'privado' || sub === 'grupo') {
      if (!isOwner) return;
      B.setModoPrivado(sub === 'privado');
      return reply({ text: sub === 'privado'
        ? '🔒 Buckshot: los efectos secretos (lupa, teléfono, items) van por *privado*.'
        : '👥 Buckshot: los efectos secretos se envían en el *grupo*, solo visibles para el jugador.' });
    }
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
      g.nombres[senderJid] = msg.pushName;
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
    const config = parsearConfig(args);
    if (!config.ok) return reply({ text: USO_CONFIG });
    const r = await B.createGame(sock, groupJid, senderJid, config.config, msg.pushName, { sinTiempo });
    if (!r.ok) return reply({ text: 'Ya hay un juego activo en el grupo.' });
    const modo = config.config
      ? `Cartuchos fijos: ${config.config.reales} vivas y ${config.config.fogueo} de fogueo por ronda.`
      : 'Cartuchos aleatorios en cada ronda.';
    const tiempo = sinTiempo ? 'Sin límite de tiempo para unirse (lo cierra el creador con *!buckshot stop*).' : 'Otros jugadores se unen con *!buckshot unirme* (120s).';
    return reply({
      text: `${REGLAS}\n\n${modo}\n\nCreador: @${senderJid.split('@')[0]}\n${tiempo}\nEl creador inicia con *!buckshot iniciar*.`,
      mentions: [senderJid],
    });
  },
};
