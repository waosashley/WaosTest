const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const AudioSticker = require('../lib/audiosticker');
const VO = require('../lib/viewonce-sticker');

const USO = 'Uso: responde a una imagen, vídeo o sticker con *!distorsion <1-999999>* (a partir de 10 la imagen ya no empeora, pero el audio sigue saturándose)';
const LIMITE_VIDEO = 16 * 1024 * 1024;
// Se limitan los dígitos para que la ganancia de audio nunca se desborde a Infinity (igual que !saturar).
const NIVEL_VALIDO = /^[1-9]\d{0,5}$/;

// Nivel visual 1-10 → factor de reducción (2x a 11x) y calidad JPEG/WebP (90 a 10); por encima de 10 no empeora más
const nivelVisual = nivel => Math.min(nivel, 10);
const factorDe = nivel => nivelVisual(nivel) + 1;
const calidadDe = nivel => 100 - nivelVisual(nivel) * 9;
// Igual que !saturar: 3 dB por nivel y recorte suave
const volumenDe = nivel => `volume=${nivel * 3}dB,asoftclip=type=tanh,alimiter=limit=0.99`;

async function descargar(media, tipo) {
  const stream = await downloadContentFromMessage(media, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

// Reduce la resolución y la vuelve a ampliar con píxeles visibles (sin suavizado)
async function pixelar(buffer, nivel, salida, animado = false) {
  const meta = await sharp(buffer, { animated: animado }).metadata();
  const ancho = meta.width;
  const alto = meta.pageHeight || meta.height;
  const f = factorDe(nivel);
  const pequeno = { width: Math.max(2, Math.round(ancho / f)), height: Math.max(2, Math.round(alto / f)) };
  const img = sharp(buffer, { animated: animado }).resize({ ...pequeno, kernel: 'nearest' });
  return salida(img.resize({ width: ancho, height: alto, kernel: 'nearest' }));
}

async function distorsionarSticker({ sock, msg, groupJid, sticker, nivel }) {
  const hash = U.hashToHex(sticker.fileSha256);
  const webp = await descargar(sticker, 'sticker');
  const animado = AudioSticker.esWebpAnimado(webp);
  const distorsionado = await pixelar(webp, nivel, img => img.webp({ quality: calidadDe(nivel) }).toBuffer(), animado);

  const guardado = AudioSticker.leerAudioSticker(hash);
  if (!guardado && !sticker.audioMessage) {
    return sock.sendMessage(groupJid, { sticker: distorsionado }, { quoted: msg });
  }
  const entrada = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_in.ogg`);
  const salidaOgg = path.join(U.TMP_DIR, `${crypto.randomBytes(6).toString('hex')}_out.ogg`);
  try {
    if (guardado) fs.writeFileSync(entrada, guardado.ogg);
    else await U.downloadMediaTo(sticker.audioMessage, 'audio', entrada);
    const seconds = guardado ? guardado.seconds : (sticker.audioMessage.seconds || 1);
    await ff.runFFmpeg(['-i', entrada, '-vn', '-af', volumenDe(nivel), '-c:a', 'libopus', '-b:a', '24k', '-ar', '48000', '-ac', '1', '-f', 'ogg', salidaOgg], '-');
    const ogg = fs.readFileSync(salidaOgg);
    await AudioSticker.enviarStickerConAudio(sock, groupJid, msg, distorsionado, ogg, seconds, animado);
  } finally {
    for (const f of [entrada, salidaOgg]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

async function distorsionarImagen({ sock, msg, groupJid, media, buffer, nivel }) {
  const entrada = buffer ?? await descargar(media, 'image');
  const salida = await pixelar(entrada, nivel, img => img.jpeg({ quality: calidadDe(nivel) }).toBuffer());
  await sock.sendMessage(groupJid, { image: salida }, { quoted: msg });
}

async function distorsionarVideo({ sock, msg, groupJid, senderJid, senderPn, media, buffer, nivel, reply }) {
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
  const outPath = path.join(U.TMP_DIR, `${id}_out.mp4`);
  try {
    if (buffer) fs.writeFileSync(inPath, buffer);
    else await U.downloadMediaTo(media, 'video', inPath);
    const f = factorDe(nivel);
    // Reduce y vuelve a ampliar la imagen con vecino más cercano; el audio se satura y se recodifica
    await ff.runFFmpeg([
      '-i', inPath, '-map', '0:v:0', '-map', '0:a?',
      '-vf', `scale=trunc(iw/${f}/2)*2:trunc(ih/${f}/2)*2:flags=neighbor,scale=trunc(iw*${f}/2)*2:trunc(ih*${f}/2)*2:flags=neighbor`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(51 - nivelVisual(nivel) * 4), '-pix_fmt', 'yuv420p',
      '-af', volumenDe(nivel), '-c:a', 'aac', '-b:a', '64k',
      '-movflags', '+faststart', '-f', 'mp4', outPath,
    ], '-');
    const video = fs.readFileSync(outPath);
    const exento = U.esDuenaPrincipal(senderJid, senderPn);
    if (!exento && video.length > LIMITE_VIDEO) return reply({ text: '⚠️ El vídeo distorsionado supera 16 MB.' });
    await sock.sendMessage(groupJid, { video, mimetype: 'video/mp4' }, { quoted: msg });
  } finally {
    for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

module.exports = {
  name: 'distorsion',
  aliases: ['distorsión'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    if (!NIVEL_VALIDO.test(args[0] || '')) return reply({ text: USO });
    const nivel = Number(args[0]);

    const citado = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = AudioSticker.obtenerStickerMessage(citado);
    try {
      if (sticker?.fileSha256 && (citado?.stickerMessage || citado?.audioStickerMessage)) {
        if (!ff.FFMPEG && (AudioSticker.leerAudioSticker(U.hashToHex(sticker.fileSha256)) || sticker.audioMessage)) {
          return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
        }
        return await distorsionarSticker({ sock, msg, groupJid, sticker, nivel });
      }

      const esVO = VO.esCitadaViewOnce(msg);
      const q = esVO ? await VO.citado(msg, groupJid, { incluirAudio: false }) : U.getQuotedMedia(msg);
      if (esVO && !q) return reply({ text: USO }); // interruptor apagado ⇒ ignoramos el view-once
      if (q?.type === 'image') return await distorsionarImagen({ sock, msg, groupJid, media: q.media, buffer: q.buffer, nivel });
      if (q?.type === 'video') {
        if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
        return await distorsionarVideo({ sock, msg, groupJid, senderJid, senderPn, media: q.media, buffer: q.buffer, nivel, reply });
      }
      return reply({ text: USO });
    } catch (e) {
      console.error('[DISTORSION]', e);
      return reply({ text: '❌ No se pudo distorsionar. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
