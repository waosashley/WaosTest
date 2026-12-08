const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const TTL = 10 * 60 * 1000;
const LIMITE_AUDIO = 16 * 1024 * 1024;
const USO = 'Uso: responde a un audio con *!uniraudio* (primero) y luego responde al segundo audio con *!uniraudio*. Alias: *!ua*.';

// Primer audio pendiente por "grupo:usuario": { buffer, extension, ts }
const pendientes = new Map();

function pendienteVigente(clave) {
  const p = pendientes.get(clave);
  if (p && Date.now() - p.ts < TTL) return p;
  pendientes.delete(clave);
  return null;
}

async function descargarBuffer(media, extension) {
  const archivo = path.join(U.TMP_DIR, `ua_${crypto.randomBytes(6).toString('hex')}${extension}`);
  try {
    await U.downloadMediaTo(media, 'audio', archivo);
    return fs.readFileSync(archivo);
  } finally {
    try { fs.unlinkSync(archivo); } catch (e) {}
  }
}

async function unir(primero, segundo) {
  const id = crypto.randomBytes(6).toString('hex');
  const rutas = [
    path.join(U.TMP_DIR, `${id}_1${primero.extension}`),
    path.join(U.TMP_DIR, `${id}_2${segundo.extension}`),
  ];
  const salida = path.join(U.TMP_DIR, `${id}_out.ogg`);
  try {
    fs.writeFileSync(rutas[0], primero.buffer);
    fs.writeFileSync(rutas[1], segundo.buffer);
    await ff.runFFmpeg([
      '-i', rutas[0], '-i', rutas[1],
      '-filter_complex', '[0:a][1:a]concat=n=2:v=0:a=1[a]', '-map', '[a]',
      '-c:a', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000',
      '-f', 'ogg', salida,
    ], '-');
    return fs.readFileSync(salida);
  } finally {
    for (const f of [...rutas, salida]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

module.exports = {
  name: 'uniraudio',
  aliases: ['ua'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, reply }) => {
    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'audio') return reply({ text: USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    const clave = `${groupJid}:${senderJid}`;
    const extension = U.audioExtFromMime(q.media.mimetype);
    const buffer = await descargarBuffer(q.media, extension).catch(e => {
      console.error('[UNIRAUDIO] descarga', e.message);
      return null;
    });
    if (!buffer) return reply({ text: '❌ No pude descargar el audio citado.' });
    if (!U.esDuenaPrincipal(senderJid, senderPn) && buffer.length > LIMITE_AUDIO) return reply({ text: '⚠️ Ese audio es demasiado grande (máx. 16 MB).' });

    const primero = pendienteVigente(clave);
    if (!primero) {
      pendientes.set(clave, { buffer, extension, ts: Date.now() });
      return reply({ text: '🎙️ Primer audio guardado. Responde al segundo audio con *!uniraudio*.' });
    }

    pendientes.delete(clave);
    try {
      const ogg = await unir(primero, { buffer, extension });
      await sock.sendMessage(groupJid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[UNIRAUDIO]', e);
      return reply({ text: '❌ No pude unir los audios. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
