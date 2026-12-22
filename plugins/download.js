const fs = require('fs');
const U = require('../lib/utils');
const D = require('../lib/descargas');
const Procesos = require('../lib/procesos');

const USO = 'Uso: *!download <enlace>* (Facebook, TikTok, X/Twitter, Instagram y más). Alias: *!tt*, *!fb*, *!ig*, *!x*. Sin guardar; la dueña puede usar *!download save <enlace>* para guardarlo.';
const USO_DUENA = `${USO}\nDueña: *!download save <enlace>*, *!download list*, *!download get <número>*, *!download delete <número>*`;
const SUBCOMANDOS_DUENA = ['list', 'get', 'delete'];
const MB = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// WhatsApp limita los videos enviados como video (64–100 MB); más grandes se envían como documento (hasta 2 GB)
const LIMITE_VIDEO_BYTES = 64 * 1024 * 1024;

// media: Buffer o { stream } (los archivos grandes se envían por stream para no cargarlos en RAM)
async function enviarArchivo(sock, groupJid, msg, { media, nombre, mimetype, tipo, bytes = 0 }, { detalles = true } = {}) {
  const opciones = { quoted: msg };
  const caption = detalles ? `📎 ${nombre}` : undefined;
  if (tipo === 'audio') return sock.sendMessage(groupJid, { audio: media, mimetype }, opciones);
  if (tipo === 'image') return sock.sendMessage(groupJid, { image: media, caption }, opciones);
  if (tipo === 'video' && bytes <= LIMITE_VIDEO_BYTES) return sock.sendMessage(groupJid, { video: media, mimetype: mimetype.startsWith('video/') ? mimetype : 'video/mp4', caption }, opciones);
  return sock.sendMessage(groupJid, { document: media, mimetype, fileName: detalles ? nombre : undefined, caption }, opciones);
}

module.exports = {
  name: 'download',
  aliases: ['tt', 'fb', 'ig', 'x'],
  subbotPublic: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    const enviarGuardado = (nombre, ruta, { mimetype, tipo }) => Procesos.seguir('descarga', { grupo: groupJid, usuario: senderJid, detalle: `enviando ${nombre}` }, async proceso => {
      proceso.verificar();
      proceso.actualizar(null, `enviando ${nombre}`);
      return enviarArchivo(sock, groupJid, msg, { media: { stream: fs.createReadStream(ruta) }, nombre, mimetype, tipo, bytes: fs.statSync(ruta).size });
    }).catch(e => reply({ text: `❌ No pude enviar ${nombre}. ${String(e.message || e).slice(0, 160)}` }));

    const esDuena = U.esPrincipalReal(senderJid, senderPn);
    const sub = (args[0] || '').toLowerCase();
    if (SUBCOMANDOS_DUENA.includes(sub) && !esDuena) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });

    if (sub === 'list') {
      const items = D.listar();
      const externos = D.listarExternos();
      if (!items.length && !externos.length) return reply({ text: 'ℹ️ No hay archivos descargados.' });
      const secciones = [];
      if (items.length) secciones.push(items.map(i => `#${i.id} ${i.nombre} (${i.tipo}, ${MB(i.bytes)})`).join('\n'));
      if (externos.length) secciones.push(`📂 *En /root/Downloads*\n${externos.map(e => `#${e.ref} ${e.nombre} (${e.tipo}, ${MB(e.bytes)})`).join('\n')}`);
      return reply({ text: `📥 *Descargas*\n${secciones.join('\n\n')}` });
    }

    if (sub === 'delete') {
      const id = Number(args[1]);
      if (!Number.isInteger(id) || !D.eliminar(id)) return reply({ text: 'Uso: !download delete <número de la lista>' });
      return reply({ text: `🗑️ Descarga #${id} eliminada.` });
    }

    if (sub === 'get' && /^r\d+$/i.test(args[1] || '')) {
      const externo = D.obtenerExterno(args[1]);
      if (!externo) return reply({ text: 'Uso: !download get <número de la lista>' });
      return enviarGuardado(externo.nombre, externo.ruta, { mimetype: externo.mimetype, tipo: externo.tipo });
    }

    if (sub === 'get') {
      const id = Number(args[1]);
      const item = Number.isInteger(id) ? D.obtener(id) : null;
      if (!item) return reply({ text: 'Uso: !download get <número de la lista>' });
      return enviarGuardado(item.nombre, D.rutaDe(item), { mimetype: item.mimetype, tipo: D.tipoDe(item.mimetype, item.nombre) });
    }

    if (!sub) return reply({ text: esDuena ? USO_DUENA : USO });
    const guardar = esDuena && sub === 'save';
    const texto = (sub === 'save' ? args.slice(1) : args).join(' ').trim();
    const url = D.validarUrl(texto);
    if (!url) return reply({ text: sub === 'save' ? 'Uso: *!download save <enlace>*' : '❌ Ese enlace no es válido. Usa http o https, sin direcciones internas.' });

    let temp = null;
    try {
      temp = await D.obtenerArchivo(url, { generico: esDuena });
      if (guardar) {
        const item = D.guardarArchivo(temp);
        temp = null;
        return reply({ text: `✅ Guardado como #${item.id}: ${item.nombre} (${item.tipo}, ${MB(item.bytes)}).\nEnviar con *!download get ${item.id}*.` });
      }
      return await enviarArchivo(sock, groupJid, msg, { media: { url: temp.ruta }, nombre: temp.nombre, mimetype: temp.mimetype, tipo: temp.tipo, bytes: temp.bytes }, { detalles: false });
    } catch (e) {
      const detalle = /unsupported url/i.test(e.message || '')
        ? 'Ese enlace no es de un sitio soportado (Facebook, TikTok, X/Twitter, Instagram…).'
        : String(e.message || e).slice(0, 160);
      return reply({ text: `❌ No pude descargar el archivo. ${detalle}` });
    } finally {
      if (temp) D.liberar(temp);
    }
  },
};
