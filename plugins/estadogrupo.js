const U = require('../lib/utils');
const BotBans = require('../lib/botbans');
const MensajesDia = require('../lib/mensajesdia');

module.exports = {
  name: 'status',
  aliases: ['estadogrupo', 'statusgrupo'],
  run: async ({ sock, groupJid, reply }) => {
    if (!groupJid?.endsWith('@g.us')) return reply({ text: 'Este comando solo funciona en grupos.' });
    const meta = await sock.groupMetadata(groupJid).catch(() => null);
    if (!meta) return reply({ text: '❌ No pude leer los datos del grupo.' });

    const botJid = sock.user?.id;
    const botNum = botJid ? U.userNum(botJid) : null;
    const botEnGrupo = meta.participants.some(p => U.userNum(p.id) === botNum || (p.lid && U.userNum(p.lid) === botNum));
    const botEncendido = !BotBans.bloqueado(groupJid);

    const texto = [
      `📊 *Estado de ${meta.subject}*`,
      `▸ Escribir: ${meta.announce ? '🔒 solo admins (cerrado)' : '🔓 todos (abierto)'}`,
      `▸ Editar info del grupo: ${meta.restrict ? 'solo admins' : 'todos'}`,
      `▸ Bot en el grupo: ${botEnGrupo ? 'sí' : 'no'}`,
      `▸ Bot encendido aquí: ${botEncendido ? 'sí' : 'no (chat baneado con !banchat)'}`,
      `▸ Mensajes hoy: ${MensajesDia.hoy(groupJid)}`,
    ].join('\n');
    return reply({ text: texto });
  },
};
