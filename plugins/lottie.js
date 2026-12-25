const { pipeline } = require('node:stream/promises');
const { downloadContentFromMessage, normalizeMessageContent } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { validarUrl, abrirHttp, limitarFlujo } = require('../lib/http-publico');
const { reemplazarExifEnWebp, metadatosPorDefecto } = require('../lib/stickermeta');
const { lottieAWebp, MAX_ENTRADA } = require('../lib/lottie');

const USO = 'Convierte una animación Lottie en sticker animado.\n\n'
  + '• Responde con *!lottie* a un archivo *.json*, *.lottie* o *.tgs*\n'
  + '• O pasa el enlace directo al archivo: *!lottie https://…*\n\n'
  + 'Hay muchas gratis en lottiefiles.com: descárgala y mándala aquí como documento.';

async function leer(flujo, signal) {
  const trozos = [];
  await pipeline(flujo, limitarFlujo(MAX_ENTRADA).flujo, async origen => { for await (const t of origen) trozos.push(t); }, { signal });
  return Buffer.concat(trozos);
}

async function deEnlace(enlace, signal) {
  const { res } = await abrirHttp(enlace, { headers: { 'user-agent': 'Mozilla/5.0' }, signal });
  if (res.statusCode !== 200 || /text\/html/i.test(res.headers['content-type'] || '')) {
    res.destroy();
    throw new Error(res.statusCode === 200 ? 'ese enlace es una página, no el archivo; descarga la animación y mándala como documento' : `el enlace respondió ${res.statusCode}`);
  }
  return leer(res, signal);
}

let turno = Promise.resolve();

module.exports = {
  name: 'lottie',
  public: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const contexto = normalizeMessageContent(msg.message)?.extendedTextMessage?.contextInfo;
    const documento = normalizeMessageContent(contexto?.quotedMessage)?.documentMessage;
    const enlace = args[0] && validarUrl(args[0]);
    if (!enlace && !documento) return reply({ text: U.aPrefijo(USO) });
    if (!enlace && !/\.(json|lottie|tgs)$/i.test(documento.fileName || '')) return reply({ text: '⚠️ Ese archivo no es *.json*, *.lottie* ni *.tgs*.' });
    if (!enlace && Number(documento.fileLength) > MAX_ENTRADA) return reply({ text: '⚠️ El archivo es muy grande (máx. 5 MB).' });
    try {
      const signal = AbortSignal.timeout(60000);
      const archivo = enlace ? await deEnlace(enlace, signal)
        : await leer(await downloadContentFromMessage(documento, 'document', { options: { signal } }), signal);
      // De una en una: convertir gasta bastante procesador.
      const mio = turno.then(() => lottieAWebp(archivo));
      turno = mio.catch(() => {});
      const { packname, author } = await metadatosPorDefecto(sock, groupJid, msg);
      await sock.sendMessage(groupJid, { sticker: reemplazarExifEnWebp(await mio, packname, author) }, { quoted: msg });
    } catch (e) {
      console.error('[LOTTIE]', e.message);
      await reply({ text: `❌ No pude hacer el sticker: ${String(e.message).slice(0, 200)}.` });
    }
  },
};
