const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const AudioSticker = require('../lib/audiosticker');
const SA = require('./sa');
const VO = require('../lib/viewonce-sticker');

const execFileAsync = promisify(execFile);

const USO = 'Uso: responde a un audio o vídeo con *!saturar <número>* (ej. !saturar 50)';
const LIMITE_VIDEO = 16 * 1024 * 1024;

// Se limitan los dígitos para que la ganancia nunca se desborde a Infinity.
const NIVEL_VALIDO = /^[1-9]\d{0,5}$/;

// Cada nivel sube 3 dB la ganancia y luego la recorta suavemente: a más nivel, más distorsión.
// Los stickers usan los mismos parámetros de codificación que !sa (que sí se reproducen en todos los clientes).
async function ejecutarSaturacion(inPath, nivel, { sticker = false } = {}) {
  const outPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_out.ogg`);
  const codec = sticker
    ? ['-c:a', 'libopus', '-b:a', '64k', '-vbr', 'on', '-application', 'audio', '-ar', '48000', '-ac', '1']
    : ['-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1'];
  try {
    await ff.runFFmpeg([
      '-i', inPath, '-vn',
      '-af', `volume=${nivel * 3}dB,asoftclip=type=tanh`,
      ...codec,
      '-f', 'ogg', outPath,
    ], '-');
    return fs.readFileSync(outPath);
  } finally {
    try { fs.unlinkSync(outPath); } catch (e) {}
  }
}

// Duración real del OGG en segundos (mínimo 1), igual que hace !sa.
async function duracionOgg(oggBuffer) {
  const tmp = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_probe.ogg`);
  try {
    fs.writeFileSync(tmp, oggBuffer);
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', tmp]);
    return Math.max(1, Math.round(parseFloat(stdout) || 1));
  } finally {
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
}

// Vídeo: intenta copiar la imagen sin recodificar; si el archivo no admite copia, la recodifica
async function ejecutarSaturacionVideo(inPath, outPath, nivel) {
  const audio = ['-map', '0:v:0', '-map', '0:a:0', '-af', `volume=${nivel * 3}dB,asoftclip=type=tanh,alimiter=limit=0.99`, '-c:a', 'aac', '-b:a', '96k'];
  const salida = ['-movflags', '+faststart', '-f', 'mp4', outPath];
  try {
    await ff.runFFmpeg(['-i', inPath, ...audio, '-c:v', 'copy', ...salida], '-');
  } catch (e) {
    if (/matches no streams/.test(e.message)) throw new Error('el vídeo no tiene audio');
    await ff.runFFmpeg(['-i', inPath, ...audio, '-c:v', 'libx264', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', ...salida], '-');
  }
  return fs.readFileSync(outPath);
}

// Devuelve el OGG saturado de un medio de audio descargable de WhatsApp
async function saturarMedia(media, nivel, buffer = null) {
  const inPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_in${buffer ? U.audioExtFromMime(buffer.mimetypeArg) : U.audioExtFromMime(media.mimetype)}`);
  try {
    if (buffer?.data) fs.writeFileSync(inPath, buffer.data);
    else await U.downloadMediaTo(media, 'audio', inPath);
    return await ejecutarSaturacion(inPath, nivel);
  } finally {
    try { fs.unlinkSync(inPath); } catch (e) {}
  }
}

// Sticker con sonido: satura su audio y lo reenvía con el mismo dibujo (animado o estático)
async function saturarSticker({ sock, msg, groupJid, sticker, nivel, reply }) {
  const hash = U.hashToHex(sticker.fileSha256);
  const guardado = AudioSticker.leerAudioSticker(hash);
  const audioMessage = sticker.audioMessage;
  if (!guardado && !audioMessage) return reply({ text: '❌ Ese sticker no tiene audio.' });

  const inPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_sticker_in.ogg`);
  try {
    const stream = await downloadContentFromMessage(sticker, 'sticker');
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    // Mismo EXIF que !sa (pack y autor por defecto): el sticker original con EXIF ajeno no se reproduce bien en todos los clientes.
    const { packname, author } = await SA.nombresDesde([], sock, groupJid, msg);
    const webp = SA.reemplazarExifEnWebp(Buffer.concat(chunks), packname, author);
    if (guardado) {
      fs.writeFileSync(inPath, guardado.ogg);
    } else {
      await U.downloadMediaTo(audioMessage, 'audio', inPath);
    }
    const ogg = await ejecutarSaturacion(inPath, nivel, { sticker: true });
    const seconds = await duracionOgg(ogg);
    await AudioSticker.enviarStickerConAudio(sock, groupJid, msg, webp, ogg, seconds, AudioSticker.esWebpAnimado(webp));
    try { AudioSticker.guardarOggPorContenido(U.sha256Hex(webp), ogg, seconds); } catch (e) { console.error('[SATURAR-RESPALDO]', e.message); }
  } catch (e) {
    console.error('[SATURAR STICKER]', e);
    return reply({ text: '❌ No se pudo saturar el sticker. ' + String(e.message || e).slice(0, 120) });
  } finally {
    try { fs.unlinkSync(inPath); } catch (e) {}
  }
}

module.exports = {
  name: 'saturar',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    if (!NIVEL_VALIDO.test(args[0] || '')) return reply({ text: USO });
    const nivel = Number(args[0]);

    const citado = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = AudioSticker.obtenerStickerMessage(citado);
    if (sticker?.fileSha256 && (citado?.stickerMessage || citado?.audioStickerMessage)) {
      if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
      return saturarSticker({ sock, msg, groupJid, sticker, nivel, reply });
    }

    const esVO = VO.esCitadaViewOnce(msg);
    const q = esVO ? await VO.citado(msg, groupJid) : U.getQuotedMedia(msg);
    if (esVO && !q) return reply({ text: USO }); // interruptor apagado ⇒ ignoramos el view-once
    if (q?.type !== 'audio' && q?.type !== 'video') return reply({ text: USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    if (q.type === 'video') {
      const id = crypto.randomBytes(6).toString('hex');
      const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
      const outPath = path.join(U.TMP_DIR, `${id}_out.mp4`);
      try {
        if (q.buffer) fs.writeFileSync(inPath, q.buffer);
        else await U.downloadMediaTo(q.media, 'video', inPath);
        const video = await ejecutarSaturacionVideo(inPath, outPath, nivel);
        const exento = U.esDuenaPrincipal(senderJid, senderPn);
        if (!exento && video.length > LIMITE_VIDEO) return reply({ text: '⚠️ El vídeo saturado supera 16 MB.' });
        await sock.sendMessage(groupJid, { video, mimetype: 'video/mp4' }, { quoted: msg });
      } catch (e) {
        console.error('[SATURAR VIDEO]', e);
        const sinAudio = /no tiene audio/.test(e.message);
        return reply({ text: sinAudio ? '❌ Ese vídeo no tiene audio.' : '❌ No se pudo saturar el vídeo. ' + String(e.message || e).slice(0, 120) });
      } finally {
        for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
      }
      return;
    }

    try {
      const ogg = await saturarMedia(q.media, nivel, q.buffer ? { data: q.buffer, mimetypeArg: q.mimetype } : null);
      await sock.sendMessage(groupJid, {
        audio: ogg,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
      }, { quoted: msg });
    } catch (e) {
      console.error('[SATURAR]', e);
      return reply({ text: '❌ No se pudo saturar el audio. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
