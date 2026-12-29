const U = require('../lib/utils');
const Saved = require('../lib/savedaudios');

module.exports = {
  name: 'saveaudio',
  run: async ({ msg, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const [lista, ...resto] = args;
    if (!lista) return reply({ text: 'Uso: responde a un audio con !saveaudio Nombre de lista (nombre del audio)' });

    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'audio') return reply({ text: '❌ Responde a un audio con *!saveaudio*.' });

    const nombre = resto.join(' ').trim() || `Audio ${Saved.obtenerLista(lista)?.audios.length + 1 || 1}`;
    if (Saved.existeNombre(lista, nombre)) return reply({ text: `❌ Ya existe un audio llamado "${nombre}" en la lista ${lista}.` });

    const mimetype = q.media.mimetype || 'audio/mpeg';
    const archivo = Saved.nuevoNombreArchivo(mimetype);
    try {
      await U.downloadMediaTo(q.media, 'audio', Saved.rutaArchivo(archivo));
    } catch (e) {
      console.error('[SAVEAUDIO]', e);
      return reply({ text: `❌ No pude descargar el audio: ${String(e.message || e).slice(0, 120)}` });
    }
    const numero = Saved.registrar(lista, nombre, archivo, mimetype);
    return reply({ text: `✅ Audio guardado en *${lista}* como #${numero}: ${nombre}` });
  },
};
