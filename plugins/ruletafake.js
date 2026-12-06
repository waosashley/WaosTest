const R = require('../lib/ruleta');
const U = require('../lib/utils');
module.exports = {
  name: 'ruletafake',
  public: true,
  run: async ({ sock, groupJid, senderJid, isOwner, args: argsOriginales, reply }) => {
    const { sinTiempo } = U.extraerNotime(argsOriginales);
    if (sinTiempo && !isOwner) return reply({ text: '🔒 Solo la dueña y las VIP pueden usar *notime*.' });
    const r = await R.createGame(sock, groupJid, senderJid, true, { sinTiempo });
    if (!r.ok) return reply({ text: r.reason });
    return reply({
      text: `🎭 *Ruleta fake creada*\n\nCreador: @${senderJid.split('@')[0]}\n60s para unirse con *!ruletarusa unirme*.\nMáx 4. *Nadie es expulsado.*\n\nRevólver: 12 recámaras, 1 bala.\nCada uno escribe *bang* en su turno.\n\nEl creador inicia con *!ruletarusa iniciar*.`,
      mentions: [senderJid],
    });
  },
};