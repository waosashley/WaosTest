const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const AudioSticker = require('../lib/audiosticker');

const USO = 'Uso: responde a un audio o vídeo con *!saturar <número>* (ej. !saturar 50)';
const LIMITE_VIDEO = 16 * 1024 * 1024;

// Se limitan los dígitos para que la ganancia nunca se desborde a Infinity.
const NIVEL_VALIDO = /^[1-9]\d{0,5}$/;

async function ejecutarSaturacion(inPath, nivel) {
  const outPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_out.ogg`);
  try {
    // Cada nivel sube 3 dB la ganancia y luego la recorta suavemente: a más nivel, más distorsión.
    await ff.runFFmpeg([
      '-i', inPath, '-vn',
      '-af', `volume=${nivel * 3}dB,asoftclip=type=tanh`,
      '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1',
      '-f', 'ogg', outPath,
    ], '-');
    return fs.readFileSync(outPath);
  } finally {
    try { fs.unlinkSync(outPath); } catch (e) {}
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
async function saturarMedia(media, nivel) {
  const inPath = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_in${U.audioExtFromMime(media.mimetype)}`);
  try {
    await U.downloadMediaTo(media, 'audio', inPath);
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
    let webp;
    let ogg;
    let seconds;
    const stream = await downloadContentFromMessage(sticker, 'sticker');
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    webp = Buffer.concat(chunks);
    if (guardado) {
      fs.writeFileSync(inPath, guardado.ogg);
      seconds = guardado.seconds;
    } else {
      await U.downloadMediaTo(audioMessage, 'audio', inPath);
      seconds = audioMessage.seconds || 1;
    }
    ogg = await ejecutarSaturacion(inPath, nivel);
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

    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'audio' && q?.type !== 'video') return reply({ text: USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    if (q.type === 'video') {
      const id = crypto.randomBytes(6).toString('hex');
      const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
      const outPath = path.join(U.TMP_DIR, `${id}_out.mp4`);
      try {
        await U.downloadMediaTo(q.media, 'video', inPath);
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
      const ogg = await saturarMedia(q.media, nivel);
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
