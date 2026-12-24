const U = require('../lib/utils');

// Comandos que cualquier owner (principal, VIP, owner o temporal) puede usar. Los exclusivos de la dueña principal no se listan.
const COMANDOS_OWNER = [
  ['!banchat / !unbanchat', 'Bloquea o desbloquea los comandos del bot en este grupo'],
  ['!banuser / !unbanuser @usuario', 'Bloquea o desbloquea los comandos del bot para el usuario'],
  ['!bmute / !bunmute @usuario', 'Hace que el bot ignore todos sus mensajes sin borrarlos, o deshace el silencio global'],
  ['!blockcmd / !unblockcmd <comando>', 'Bloquea o desbloquea un comando en este grupo'],
  ['!blockcmdlist', 'Lista los comandos bloqueados'],
  ['!stickerwarns on/off', 'Activa o desactiva los #warn por stickers baneados'],
  ['!desbanaraudios', 'Quita todos los baneos de audio (temporal)'],
  ['!grouplist', 'Lista los grupos donde está el bot'],
  ['!join <enlace>', 'Hace que el bot entre a un grupo'],
  ['!leavegc [id@g.us]', 'Hace que el bot salga de un grupo'],
  ['!numero', 'Muestra el número de un @lid (responde o menciona)'],
  ['!setppbot', 'Cambia la foto de perfil del bot (responde a una imagen)'],
  ['!cleartmp', 'Borra los archivos temporales'],
  ['!triviamath rank / stop', 'Gestiona la trivia matemática'],
  ['!owner list', 'Lista los owner'],
  ['!staff', 'Lista los dueños del bot'],
  ['!ping', 'Comprueba si el bot responde'],
];

module.exports = {
  name: 'cowners',
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo los owners pueden usar este comando.' });
    }
    const lista = COMANDOS_OWNER.map(([cmd, d]) => `*${cmd}*\n${d}`).join('\n\n');
    return reply({ text: U.aPrefijo(`🔐 *Comandos exclusivos de owner*\n\n${lista}`) });
  },
};
