const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('./utils');
const ff = require('./ffmpeg');

const MAX = 10;

// Convierte "1.25", "1,5" o "2x" en número. Devuelve null si no es válido o está fuera de (1, 10].
function parseFactor(texto) {
  const m = String(texto || '').trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)x?$/);
  if (!m) return null;
  const f = Number(m[1].replace(',', '.'));
  return f > 1 && f <= MAX ? f : null;
}

// atempo solo admite 0.5–2 por filtro: se encadenan los necesarios.
function cadenaTempo(t) {
  const filtros = [];
  let r = t;
  while (r > 2) { filtros.push(2); r /= 2; }
  while (r < 0.5) { filtros.push(0.5); r /= 0.5; }
  filtros.push(Number(r.toFixed(6)));
  return filtros.map(v => `atempo=${v}`).join(',');
}

// Aplica una velocidad (>1 más rápido, <1 más lento) a un audio o video respondido.
async function cambiarVelocidad({ sock, msg, groupJid, q, velocidad, reply }) {
  const id = crypto.randomBytes(6).toString('hex');
  const esVideo = q.type === 'video';
  const inPath = path.join(U.TMP_DIR, `${id}_in${esVideo ? '.mp4' : U.audioExtFromMime(q.media.mimetype)}`);
  const outPath = path.join(U.TMP_DIR, `${id}_out.${esVideo ? 'mp4' : 'ogg'}`);
  try {
    await U.downloadMediaTo(q.media, q.type, inPath);
    if (esVideo) {
      const salida = ['-movflags', '+faststart', '-f', 'mp4', outPath];
      const codecVideo = ['-c:v', 'libx264', '-vf', `setpts=PTS/${velocidad},scale=trunc(iw/2)*2:trunc(ih/2)*2`, '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p'];
      try {
        await ff.runFFmpeg(['-i', inPath, '-map', '0:v:0', '-map', '0:a:0', ...codecVideo, '-af', cadenaTempo(velocidad), '-c:a', 'aac', '-b:a', '96k', ...salida], '-');
      } catch (e) {
        if (!/matches no streams|set value '0:a:0'/.test(e.message)) throw e;
        // Vídeo sin audio: solo se ajusta la imagen
        await ff.runFFmpeg(['-i', inPath, '-map', '0:v:0', ...codecVideo, ...salida], '-');
      }
      await sock.sendMessage(groupJid, { video: fs.readFileSync(outPath), mimetype: 'video/mp4' }, { quoted: msg });
      return;
    }
    await ff.runFFmpeg([
      '-i', inPath, '-map', '0:a:0', '-vn', '-t', '600',
      '-af', cadenaTempo(velocidad),
      '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1',
      '-f', 'ogg', outPath,
    ], '-');
    await sock.sendMessage(groupJid, { audio: fs.readFileSync(outPath), mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
  } catch (e) {
    console.error('[VELOCIDAD]', e);
    if (/matches no streams|set value '0:a:0'/.test(e.message)) return reply({ text: '❌ Ese vídeo no tiene audio.' });
    return reply({ text: '❌ No se pudo cambiar la velocidad. ' + String(e.message || e).slice(0, 120) });
  } finally {
    for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

// Comando completo: sentido 'rapido' o 'lento'. Responde a un audio o video con !fast <factor> o !slow <factor>.
async function ejecutar({ sock, msg, groupJid, args, reply, sentido, comando }) {
  const uso = `Uso: responde a un audio o vídeo con *!${comando} 1.25x* (factor entre 1 y ${MAX}, ej. 1.5 o 2x).`;
  const factor = parseFactor(args[0]);
  if (!factor) return reply({ text: uso });
  const q = U.getQuotedMedia(msg);
  if (!q || (q.type !== 'audio' && q.type !== 'video')) return reply({ text: uso });
  const velocidad = sentido === 'rapido' ? factor : 1 / factor;
  return cambiarVelocidad({ sock, msg, groupJid, q, velocidad, reply });
}

module.exports = { parseFactor, cadenaTempo, ejecutar };
