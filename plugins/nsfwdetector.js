const U = require('../lib/utils');
const NsfwDetector = require('../lib/nsfwdetector');

const USO = 'Uso: !nd on|off | !nd check (responde a un archivo) | !nd exeption add (responde a un archivo) | !nd exeption del (responde a un archivo o pon el número de !nd exeption list) | !nd exeption list';

// Obtiene el hash del archivo respondido (o del propio mensaje si trae medio)
async function hashDelArchivo(msg) {
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return (await NsfwDetector.hashDeMedio(quoted)) || (await NsfwDetector.hashDeMedio(msg.message));
}

// Como hashDelArchivo, pero también analiza el contenido con la API (sin borrar nada)
async function diagnosticarArchivo(msg) {
  const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  return (await NsfwDetector.diagnosticar(quoted)) || (await NsfwDetector.diagnosticar(msg.message));
}

async function comprobarArchivo({ msg, reply }) {
  let d;
  try { d = await diagnosticarArchivo(msg); }
  catch (e) {
    console.error('[ND-CHECK]', e.message);
    return reply({ text: '❌ No pude analizar el archivo.' });
  }
  if (!d) return reply({ text: 'Responde a una foto, sticker, GIF o vídeo con !nd check' });
  const nsfw = d.nsfw ? '🔞 Sí, es +18' : '✅ No, no es +18';
  const excepcion = d.excepcion ? '📌 Sí, está en las excepciones' : '➖ No, no está en las excepciones';
  return reply({ text: `🔍 Resultado de ${d.tipo} (${d.hash.slice(0, 12)}):\nNSFW: ${nsfw}\nExcepciones: ${excepcion}` });
}

async function gestionarExcepciones({ msg, args, senderJid, senderPn, reply }) {
  if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo el staff del bot puede gestionar las excepciones.' });
  const sub = (args[1] || '').toLowerCase();

  if (sub === 'list') {
    const lista = NsfwDetector.listaExcepciones();
    if (!lista.length) return reply({ text: '📋 No hay excepciones +18.' });
    const lineas = lista.map((e, i) => `${i + 1}. ${e.tipo} · ${e.hash.slice(0, 12)}`);
    return reply({ text: `📋 Excepciones +18 (todos los grupos):\n${lineas.join('\n')}` });
  }

  if (sub === 'add') {
    let archivo;
    try { archivo = await hashDelArchivo(msg); }
    catch (e) {
      console.error('[ND-EXCEPCION]', e.message);
      return reply({ text: '❌ No pude descargar el archivo.' });
    }
    if (!archivo) return reply({ text: 'Responde a una foto, sticker, GIF o vídeo con !nd exeption add' });
    if (NsfwDetector.esExcepcion(archivo.hash)) return reply({ text: '⚠️ Ese archivo ya está en las excepciones.' });
    NsfwDetector.añadirExcepcion(archivo.hash, archivo.tipo);
    return reply({ text: '✅ Archivo añadido a las excepciones de todos los grupos: no se borrará por el detector +18.' });
  }

  if (sub === 'del') {
    const numero = Number(args[2]);
    let hash;
    if (Number.isInteger(numero) && numero > 0) {
      const lista = NsfwDetector.listaExcepciones();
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
    if (!NsfwDetector.quitarExcepcion(hash)) return reply({ text: '⚠️ Ese archivo no está en las excepciones.' });
    return reply({ text: '🗑️ Excepción eliminada.' });
  }

  return reply({ text: USO });
}

// Botón "Falso positivo" de la alerta +18: el archivo queda en las excepciones y no se volverá a borrar
async function marcarFalsoPositivo(ctx) {
  const { args, senderJid, senderPn, reply } = ctx;
  if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo el staff del bot puede marcar falsos positivos.' });
  const [, tipo, hash] = args;
  if (!tipo || !/^[a-f0-9]{64}$/.test(hash || '')) return reply({ text: 'Uso: !nd falso <tipo> <hash>' });
  if (NsfwDetector.esExcepcion(hash)) return reply({ text: '⚠️ Ese archivo ya está en las excepciones.' });
  NsfwDetector.añadirExcepcion(hash, tipo);
  const reenviado = await NsfwDetector.reenviarDesbaneado(ctx.sock, hash).catch(e => { console.error('[ND-FALSO]', e.message); return false; });
  return reply({ text: reenviado
    ? '✅ Marcado como falso positivo. Se reenvió el archivo al grupo.'
    : '✅ Marcado como falso positivo: este archivo no se borrará por el detector +18. (No estaba en memoria, así que no se reenvió.)' });
}

// En el grupo, borra fotos, stickers, GIFs y vídeos +18 detectados por la API (admins; apagado por defecto)
module.exports = {
  name: 'nsfwdetector',
  aliases: ['nd'],
  run: async (ctx) => {
    const { groupJid, args, isAdmin, reply } = ctx;
    if ((args[0] || '').toLowerCase() === 'falso') return marcarFalsoPositivo(ctx);
    if (!isAdmin) return reply({ text: '🔒 Solo admins pueden usar esta opción.' });
    const op = (args[0] || '').toLowerCase();
    if (op === 'check') return comprobarArchivo(ctx);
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
