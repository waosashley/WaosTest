const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const AdmZip = require('adm-zip');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { parseTiempo } = require('./cutaudio');

const USO = 'Uso: responde a un vídeo con:\n' +
  '*!fotogramas* → todo el vídeo\n' +
  '*!fotogramas 00:03 00:14* → solo del segundo 3 al 14\n' +
  '*!fotogramas 00:03* → desde el segundo 3 hasta el final\n' +
  'Se envía un zip con todos los fotogramas originales, el audio y un info.txt con los datos del vídeo.';

function fmtTiempo(segundos) {
  const s = Math.round(segundos);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${String(m).padStart(2, '0')}:${r}`;
}

function leerFps(texto) {
  const [a, b] = String(texto || '0/1').split('/').map(Number);
  return b ? Math.round((a / b) * 100) / 100 : 0;
}

function probar(file) {
  return new Promise((resolve, reject) => {
    execFile('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { maxBuffer: 5 * 1024 * 1024 }, (err, out) => (err ? reject(err) : resolve(JSON.parse(out))));
  });
}

// Datos básicos del vídeo original para el info.txt
async function infoVideo(inPath) {
  const datos = await probar(inPath);
  const video = datos.streams.find(s => s.codec_type === 'video');
  const audio = datos.streams.find(s => s.codec_type === 'audio');
  const duracion = Number(datos.format.duration) || Number(video?.duration) || 0;
  return {
    duracion,
    ancho: video?.width,
    alto: video?.height,
    fps: leerFps(video?.avg_frame_rate || video?.r_frame_rate),
    codecVideo: video?.codec_name,
    codecAudio: audio?.codec_name,
    tieneAudio: !!audio,
    bytes: Number(datos.format.size) || 0,
  };
}

// Audio del tramo en Opus; null si el vídeo no tiene pista de audio
async function extraerAudio(inPath, recorte, oggPath) {
  try {
    await ff.runFFmpeg(['-i', inPath, ...recorte, '-vn', '-map', '0:a:0?', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg', oggPath], '-', { prioridadBaja: true });
  } catch (e) {
    return null;
  }
  return fs.existsSync(oggPath) && fs.statSync(oggPath).size > 0 ? fs.readFileSync(oggPath) : null;
}

// Todos los fotogramas del tramo a su resolución original (-vsync 0 evita duplicar o descartar por fps)
async function extraerFotogramas(inPath, recorte, dirFotogramas, filtro) {
  await ff.runFFmpeg([
    '-i', inPath, ...recorte,
    ...(filtro ? ['-vf', filtro] : []),
    '-vsync', '0',
    '-q:v', '2',
    path.join(dirFotogramas, 'fotograma_%05d.jpg'),
  ], '-', { prioridadBaja: true });
  return fs.readdirSync(dirFotogramas).filter(f => f.endsWith('.jpg')).sort();
}

// Núcleo compartido: !fotogramas (todos) y !rfotogramas (fotogramas clave) solo cambian el filtro
async function ejecutar({ sock, msg, groupJid, args, reply }, { uso = USO, filtro = null, descripcion = 'todos, resolución original', nombreZip = 'video_fotogramas.zip' } = {}) {
    if (args.length > 2) return reply({ text: uso });
    const inicio = args.length ? parseTiempo(args[0]) : 0;
    const fin = args.length === 2 ? parseTiempo(args[1]) : null;
    if (inicio === null || (args.length === 2 && fin === null)) return reply({ text: uso });
    if (fin !== null && fin <= inicio) {
      return reply({ text: '⚠️ El tiempo final debe ser mayor que el inicial.' });
    }

    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'video') return reply({ text: uso });

    const id = crypto.randomBytes(6).toString('hex');
    const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
    const oggPath = path.join(U.TMP_DIR, `${id}_audio.ogg`);
    const dirFotogramas = path.join(U.TMP_DIR, `${id}_frames`);
    try {
      await reply({ text: '🎞️ Extrayendo fotogramas...' });
      await U.downloadMediaTo(q.media, 'video', inPath);
      const info = await infoVideo(inPath);

      if (inicio >= info.duracion) {
        return reply({ text: `⚠️ El tramo empieza después del final del vídeo (${fmtTiempo(info.duracion)}).` });
      }
      const finReal = fin === null ? info.duracion : Math.min(fin, info.duracion);
      const duracionTramo = finReal - inicio;
      const recorte = args.length ? ['-ss', String(inicio), '-t', String(duracionTramo)] : [];
      const tramo = args.length ? `${fmtTiempo(inicio)} – ${fmtTiempo(finReal)}` : 'completo';

      fs.mkdirSync(dirFotogramas, { recursive: true });
      const fotogramas = await extraerFotogramas(inPath, recorte, dirFotogramas, filtro);
      if (!fotogramas.length) return reply({ text: '❌ No encontré fotogramas en ese tramo.' });
      const ogg = await extraerAudio(inPath, recorte, oggPath);

      const lineas = [
        '📹 Información del vídeo',
        `Duración original: ${fmtTiempo(info.duracion)}`,
        `Resolución: ${info.ancho}x${info.alto}`,
        `FPS original: ${info.fps}`,
        `Códec de vídeo: ${info.codecVideo || 'desconocido'}`,
        `Audio: ${info.tieneAudio ? `sí (${info.codecAudio})` : 'no'}`,
        `Tamaño: ${(info.bytes / (1024 * 1024)).toFixed(2)} MB`,
        '',
        '✂️ Extracción',
        `Tramo: ${tramo}`,
        `Duración del tramo: ${fmtTiempo(duracionTramo)}`,
        `Fotogramas: ${fotogramas.length} (${descripcion})`,
        `Audio incluido: ${ogg ? 'sí (audio.ogg)' : 'no'}`,
      ];

      const zip = new AdmZip();
      for (const f of fotogramas) zip.addLocalFile(path.join(dirFotogramas, f), '', f);
      if (ogg) zip.addFile('audio.ogg', ogg);
      zip.addFile('info.txt', Buffer.from(lineas.join('\n'), 'utf8'));
      await sock.sendMessage(groupJid, {
        document: zip.toBuffer(),
        mimetype: 'application/zip',
        fileName: nombreZip,
        caption: `🎞️ ${fotogramas.length} fotogramas (${tramo})`,
      }, { quoted: msg });
    } catch (e) {
      console.error('[FOTOGRAMAS]', e);
      return reply({ text: '❌ No se pudieron extraer los fotogramas. ' + String(e.message || e).slice(0, 120) });
    } finally {
      try { fs.unlinkSync(inPath); } catch (e) {}
      try { fs.unlinkSync(oggPath); } catch (e) {}
      fs.rmSync(dirFotogramas, { force: true, recursive: true });
    }
}

module.exports = {
  name: 'fotogramas',
  public: true,
  run: ctx => ejecutar(ctx),
  ejecutar,
};
