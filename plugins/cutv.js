const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { parseTiempo } = require('./cutaudio');
const AudioSticker = require('../lib/audiosticker');

const usoDe = comoSticker => {
  const c = comoSticker ? 'scutv' : 'cutv';
  return 'Uso: responde a un vídeo con:\n' +
    `*!${c} 00:25 01:20* → recorta del segundo 25 al 1:20\n` +
    `*!${c} 00:25* → quita solo el inicio (hasta el final)\n` +
    'Formatos: ss, mm:ss o hh:mm:ss (ej. 90 o 1:30).' +
    (comoSticker ? '\nEl sticker dura como máximo 8 segundos.' : '');
};
const LIMITE_VIDEO = 16 * 1024 * 1024;

let pendientes = 0;
let cola = Promise.resolve();

const LIMITE_STICKER = 500 * 1024;
const DURACION_STICKER = 8;
const FILTRO_STICKER = 'fps=15,format=rgba,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';

// Audio del recorte en Opus; null si el vídeo no tiene pista de audio
async function extraerAudio(inPath, recorte, oggPath) {
  try {
    await ff.runFFmpeg(['-i', inPath, ...recorte, '-vn', '-map', '0:a:0?', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg', oggPath], '-', { prioridadBaja: true });
  } catch (e) {
    return null;
  }
  return fs.existsSync(oggPath) && fs.statSync(oggPath).size > 0 ? fs.readFileSync(oggPath) : null;
}

async function procesar({ sock, msg, groupJid, q, inicio, fin, reply, exento, comoSticker }) {
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
  const outPath = path.join(U.TMP_DIR, `${id}_out.${comoSticker ? 'webp' : 'mp4'}`);
  const oggPath = path.join(U.TMP_DIR, `${id}_audio.ogg`);
  await reply({ text: '🎬 Recortando...' });
  try {
    await U.downloadMediaTo(q.media, 'video', inPath);
    const recorte = ['-ss', String(inicio)];
    if (comoSticker) {
      const duracion = Math.min(fin !== null ? fin - inicio : DURACION_STICKER, DURACION_STICKER);
      recorte.push('-t', String(duracion));
      await ff.runFFmpeg([
        '-i', inPath, ...recorte,
        '-vf', FILTRO_STICKER, '-an',
        '-c:v', 'libwebp_anim', '-loop', '0', '-compression_level', '2', '-quality', '70',
        outPath,
      ], '-', { prioridadBaja: true });
      const sticker = fs.readFileSync(outPath);
      if (!exento && sticker.length > LIMITE_STICKER) {
        return reply({ text: '⚠️ El sticker supera 500 KB. Usa un tramo más corto.' });
      }
      const ogg = await extraerAudio(inPath, recorte, oggPath);
      if (!ogg) return reply({ sticker });
      await AudioSticker.enviarStickerConAudio(sock, groupJid, msg, sticker, ogg, duracion, true);
      return;
    }
    if (fin !== null) recorte.push('-t', String(fin - inicio));
    await ff.runFFmpeg([
      '-i', inPath, ...recorte,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart',
      '-f', 'mp4', outPath,
    ], '-', { prioridadBaja: true });
    const video = fs.readFileSync(outPath);
    if (!exento && video.length > LIMITE_VIDEO) {
      return reply({ text: '⚠️ El vídeo recortado supera 16 MB. Usa un tramo más corto.' });
    }
    await reply({ video, mimetype: 'video/mp4', caption: '✅ Video listo' });
  } catch (e) {
    console.error('[CUTV]', e);
    return reply({ text: '❌ No se pudo cortar el vídeo. ' + String(e.message || e).slice(0, 120) });
  } finally {
    for (const f of [inPath, outPath, oggPath]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

async function cortar({ sock, msg, groupJid, senderJid, senderPn, args, reply }, comoSticker) {
  const uso = usoDe(comoSticker);
  if (args.length < 1 || args.length > 2) return reply({ text: uso });

  const inicio = parseTiempo(args[0]);
  const fin = args.length === 2 ? parseTiempo(args[1]) : null;
  if (inicio === null || (args.length === 2 && fin === null)) return reply({ text: uso });
  if (fin !== null && fin <= inicio) {
    return reply({ text: '⚠️ El tiempo final debe ser mayor que el inicial.' });
  }

  const q = U.getQuotedMedia(msg);
  if (q?.type !== 'video') return reply({ text: uso });

  // Cola: cada vídeo espera a que termine el anterior para no saturar el servidor
  if (pendientes > 0) reply({ text: `⏳ Tu vídeo está en cola (${pendientes} delante).` });
  pendientes++;
  const exento = U.esDuenaPrincipal(senderJid, senderPn);
  const tarea = cola.then(() => procesar({ sock, msg, groupJid, q, inicio, fin, reply, exento, comoSticker }));
  cola = tarea.catch(() => {});
  try {
    await tarea;
  } finally {
    pendientes--;
  }
}

module.exports = {
  name: 'cutv',
  public: true,
  run: ctx => cortar(ctx, false),
  cortar,
};
