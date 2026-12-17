const NsfwDetector = require('../lib/nsfwdetector');

const USO = 'Uso: !nd on|off | !nd exeption add (responde a un archivo) | !nd exeption del (responde a un archivo o pon el número de !nd exeption list) | !nd exeption list';

// Obtiene el hash del archivo respondido (o del propio mensaje si trae medio)
async function hashDelArchivo(msg) {
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return (await NsfwDetector.hashDeMedio(quoted)) || (await NsfwDetector.hashDeMedio(msg.message));
}

async function gestionarExcepciones({ msg, groupJid, args, reply }) {
  const sub = (args[1] || '').toLowerCase();

  if (sub === 'list') {
    const lista = NsfwDetector.listaExcepciones(groupJid);
    if (!lista.length) return reply({ text: '📋 No hay excepciones en este grupo.' });
    const lineas = lista.map((e, i) => `${i + 1}. ${e.tipo} · ${e.hash.slice(0, 12)}`);
    return reply({ text: `📋 Excepciones +18 de este grupo:\n${lineas.join('\n')}` });
  }

  if (sub === 'add') {
    let archivo;
    try { archivo = await hashDelArchivo(msg); }
    catch (e) {
      console.error('[ND-EXCEPCION]', e.message);
      return reply({ text: '❌ No pude descargar el archivo.' });
    }
    if (!archivo) return reply({ text: 'Responde a una foto, sticker, GIF o vídeo con !nd exeption add' });
    if (NsfwDetector.esExcepcion(groupJid, archivo.hash)) return reply({ text: '⚠️ Ese archivo ya está en las excepciones.' });
    NsfwDetector.añadirExcepcion(groupJid, archivo.hash, archivo.tipo);
    return reply({ text: '✅ Archivo añadido a las excepciones: no se borrará por el detector +18.' });
  }

  if (sub === 'del') {
    const numero = Number(args[2]);
    let hash;
    if (Number.isInteger(numero) && numero > 0) {
      const lista = NsfwDetector.listaExcepciones(groupJid);
      if (!lista[numero - 1]) return reply({ text: `❌ No hay ninguna excepción con el número ${numero}.` });
      hash = lista[numero - 1].hash;
    } else {
      let archivo;
      try { archivo = await hashDelArchivo(msg); }
      catch (e) {
        console.error('[ND-EXCEPCION]', e.message);
        return reply({ text: '❌ No pude descargar el archivo.' });
      }
      if (!archivo) return reply({ text: 'Responde a un archivo con !nd exeption del, o usa !nd exeption del <número> (ver !nd exeption list)' });
      hash = archivo.hash;
    }
    if (!NsfwDetector.quitarExcepcion(groupJid, hash)) return reply({ text: '⚠️ Ese archivo no está en las excepciones.' });
    return reply({ text: '🗑️ Excepción eliminada.' });
  }

  return reply({ text: USO });
}

// En el grupo, borra fotos, stickers, GIFs y vídeos +18 detectados por la API (admins; apagado por defecto)
module.exports = {
  name: 'nsfwdetector',
  aliases: ['nd'],
  run: async (ctx) => {
    const { groupJid, args, isAdmin, reply } = ctx;
    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden usar esta opción.' });
    const op = (args[0] || '').toLowerCase();
    if (op === 'exeption' || op === 'exception') return gestionarExcepciones(ctx);
    if (op !== 'on' && op !== 'off') {
      const estado = NsfwDetector.estaActivo(groupJid) ? 'activado' : 'desactivado';
      return reply({ text: `${USO}\nDetector ahora: ${estado}` });
    }
    NsfwDetector.setActivo(groupJid, op === 'on');
    return reply({ text: op === 'on'
      ? '🔞 Detector +18 activo: las fotos, stickers, GIFs y vídeos +18 se borrarán (excepto admins y owners).'
      : '🔓 Detector +18 desactivado.' });
  },
};
