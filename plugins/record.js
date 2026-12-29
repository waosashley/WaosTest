const U = require('../lib/utils');
const Record = require('../lib/record');

module.exports = {
  name: 'record',
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const op = (args[0] || '').toLowerCase();

    if (op === 'start') {
      if (!Record.iniciar(groupJid)) return reply({ text: '⏺️ Ya hay una grabación activa en este grupo. Usa !record stop para terminarla.' });
      return reply({ text: '⏺️ Grabación iniciada. Usa !record stop para recibir el registro en un .txt' });
    }

    if (op === 'stop') {
      const sesion = Record.detener(groupJid);
      if (!sesion) return reply({ text: 'No hay ninguna grabación activa en este grupo.' });
      const cabecera = `Grabación del ${sesion.inicio.toISOString()} al ${new Date().toISOString()}\nMensajes: ${sesion.lineas.length}\n\n`;
      const nombre = `record-${sesion.inicio.toISOString().replace(/[:.]/g, '-')}.txt`;
      return sock.sendMessage(groupJid, {
        document: Buffer.from(cabecera + sesion.lineas.join('\n'), 'utf8'),
        mimetype: 'text/plain',
        fileName: nombre,
        caption: `⏹️ Grabación terminada: ${sesion.lineas.length} mensajes.`,
      });
    }

    return reply({ text: 'Uso: !record start | !record stop' });
  },
};
