const U = require('../lib/utils');
const D = require('../lib/descargas');

const USO = 'Uso (solo dueña principal):\n*!download <link>*\n*!download list*\n*!download get <número>*\n*!download delete <número>*';
const MB = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

module.exports = {
  name: 'download',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'list') {
      const items = D.listar();
      if (!items.length) return reply({ text: 'ℹ️ No hay archivos descargados.' });
      const lineas = items.map(i => `#${i.id} ${i.nombre} (${i.tipo}, ${MB(i.bytes)})`);
      return reply({ text: `📥 *Descargas*\n${lineas.join('\n')}` });
    }

    if (sub === 'delete') {
      const id = Number(args[1]);
      if (!Number.isInteger(id) || !D.eliminar(id)) return reply({ text: 'Uso: !download delete <número de la lista>' });
      return reply({ text: `🗑️ Descarga #${id} eliminada.` });
    }

    if (sub === 'get') {
      const id = Number(args[1]);
      const item = Number.isInteger(id) ? D.obtener(id) : null;
      if (!item) return reply({ text: 'Uso: !download get <número de la lista>' });
      const buffer = D.leer(item);
      const tipo = D.tipoDe(item.mimetype, item.nombre);
      const caption = `📎 ${item.nombre}`;
      const opciones = { quoted: msg };
      if (tipo === 'audio') return sock.sendMessage(groupJid, { audio: buffer, mimetype: item.mimetype }, opciones);
      if (tipo === 'image') return sock.sendMessage(groupJid, { image: buffer, caption }, opciones);
      if (tipo === 'video') return sock.sendMessage(groupJid, { video: buffer, mimetype: item.mimetype.startsWith('video/') ? item.mimetype : 'video/mp4', caption }, opciones);
      return sock.sendMessage(groupJid, { document: buffer, mimetype: item.mimetype, fileName: item.nombre, caption }, opciones);
    }

    if (!sub) return reply({ text: USO });
    const url = args.join(' ').trim();
    if (!D.validarUrl(url)) return reply({ text: '❌ Ese enlace no es válido. Usa http o https, sin direcciones internas.' });
    await reply({ text: '⏳ Descargando…' });
    try {
      const item = await D.descargar(url);
      return reply({ text: `✅ Guardado como #${item.id}: ${item.nombre} (${item.tipo}, ${MB(item.bytes)}).\nEnviar con *!download get ${item.id}*.` });
    } catch (e) {
      return reply({ text: `❌ No pude descargar el archivo. ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
