const U = require('../lib/utils');

// Comandos de staff: los pueden usar la dueña, los owners y los VIP (también temporales). Los que exigen más rol no se listan.
const COMANDOS_OWNER = [
  ['!banchat / !unbanchat', 'Bloquea o desbloquea los comandos del bot en este grupo'],
  ['!banuser / !unbanuser @usuario', 'Bloquea o desbloquea los comandos del bot para el usuario'],
  ['!bmute @usuario [tiempo] / !bunmute @usuario', 'Silencio global sin borrar mensajes. Ejemplo: !bmute @usuario 10m'],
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
  ['!owner list / !vip list', 'Lista los owners o los VIP'],
  ['!staff', 'Lista la dueña, los testers, los owners y los VIP'],
  ['!ping', 'Comprueba si el bot responde'],
];

module.exports = {
  name: 'cowners',
  comandos: COMANDOS_OWNER,
  run: async ({ senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la dueña, los owners y los VIP pueden usar este comando.' });
    }
    const lista = COMANDOS_OWNER.map(([cmd, d]) => `*${cmd}*\n${d}`).join('\n\n');
    return reply({ text: U.aPrefijo(`🔐 *Comandos para owners y VIP*\n\n${lista}`) });
  },
};
