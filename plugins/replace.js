const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const TTL = 10 * 60 * 1000;
const LIMITE_VIDEO = 16 * 1024 * 1024;
const LIMITE_AUDIO = 16 * 1024 * 1024;
const USO = 'Uso: responde a un vídeo con *!replace* y luego responde a un audio con *!replace* (o al revés).\nEl vídeo se cortará si el audio es más corto.';

// Primer media pendiente por "grupo:usuario": { type, buffer, extension, ts }
const pendientes = new Map();

function pendienteVigente(clave) {
  const p = pendientes.get(clave);
  if (p && Date.now() - p.ts < TTL) return p;
  pendientes.delete(clave);
  return null;
}

async function descargarBuffer(media, type, extension) {
  const archivo = path.join(U.TMP_DIR, `replace_${crypto.randomBytes(6).toString('hex')}${extension}`);
  try {
    await U.downloadMediaTo(media, type, archivo);
    return fs.readFileSync(archivo);
  } finally {
    try { fs.unlinkSync(archivo); } catch (e) {}
  }
}

// Copia el vídeo sin recodificar; si el códec no cabe en mp4, recodifica
async function reemplazar(video, audio) {
  const id = crypto.randomBytes(6).toString('hex');
  const videoPath = path.join(U.TMP_DIR, `${id}_video.mp4`);
  const audioPath = path.join(U.TMP_DIR, `${id}_audio${audio.extension}`);
  const salida = path.join(U.TMP_DIR, `${id}_out.mp4`);
  try {
    fs.writeFileSync(videoPath, video.buffer);
    fs.writeFileSync(audioPath, audio.buffer);
    const mapeo = ['-i', videoPath, '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart'];
    try {
      await ff.runFFmpeg([...mapeo, '-c:v', 'copy', '-f', 'mp4', salida], '-', { prioridadBaja: true });
    } catch (e) {
      await ff.runFFmpeg([...mapeo, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-f', 'mp4', salida], '-', { prioridadBaja: true });
    }
    return fs.readFileSync(salida);
  } finally {
    for (const f of [videoPath, audioPath, salida]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

module.exports = {
  name: 'replace',
  public: true,
  run: async ({ msg, groupJid, senderJid, senderPn, reply }) => {
    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'video' && q?.type !== 'audio') return reply({ text: USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    const exento = U.esDuenaPrincipal(senderJid, senderPn);
    const limite = q.type === 'video' ? LIMITE_VIDEO : LIMITE_AUDIO;
    const clave = `${groupJid}:${senderJid}`;
    const extension = q.type === 'video' ? '.mp4' : U.audioExtFromMime(q.media.mimetype);
    const buffer = await descargarBuffer(q.media, q.type, extension).catch(e => {
      console.error('[REPLACE] descarga', e.message);
      return null;
    });
    if (!buffer) return reply({ text: `❌ No pude descargar el ${q.type === 'video' ? 'vídeo' : 'audio'} citado.` });
    if (!exento && buffer.length > limite) return reply({ text: `⚠️ Ese ${q.type === 'video' ? 'vídeo' : 'audio'} es demasiado grande (máx. 16 MB).` });

    const actual = { type: q.type, buffer, extension, ts: Date.now() };
    const previo = pendienteVigente(clave);
    if (!previo || previo.type === q.type) {
      pendientes.set(clave, actual);
      const otro = q.type === 'video' ? 'audio' : 'vídeo';
      return reply({ text: `🎞️ ${q.type === 'video' ? 'Vídeo' : 'Audio'} guardado. Responde a un ${otro} con *!replace*.` });
    }

    pendientes.delete(clave);
    const video = q.type === 'video' ? actual : previo;
    const audio = q.type === 'audio' ? actual : previo;
    try {
      const salida = await reemplazar(video, audio);
      if (!exento && salida.length > LIMITE_VIDEO) return reply({ text: '⚠️ El vídeo resultante supera 16 MB. Usa un vídeo o audio más corto.' });
      await reply({ video: salida, mimetype: 'video/mp4', caption: '✅ Audio reemplazado' });
    } catch (e) {
      console.error('[REPLACE]', e);
      return reply({ text: '❌ No pude reemplazar el audio. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
