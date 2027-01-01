const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const AudioSticker = require('../lib/audiosticker');
const VO = require('../lib/viewonce-sticker');

const USO = 'Uso: responde a una imagen, vídeo o sticker con *!borroso <1-10>* (10 = lo más borroso)';
const LIMITE_VIDEO = 16 * 1024 * 1024;
const NIVEL_VALIDO = /^(10|[1-9])$/;

// Nivel 1-10 → desenfoque gaussiano (sigma 1.2 a 12)
const sigmaDe = nivel => nivel * 1.2;

async function descargar(media, tipo) {
  const stream = await downloadContentFromMessage(media, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

// Sticker (estático o animado). Si trae sonido, el audio original se conserva tal cual.
async function borrarSticker({ sock, msg, groupJid, sticker, nivel, reply }) {
  const sigma = sigmaDe(nivel);
  const hash = U.hashToHex(sticker.fileSha256);
  const webp = await descargar(sticker, 'sticker');
  const animado = AudioSticker.esWebpAnimado(webp);
  const borroso = await sharp(webp, { animated: animado }).blur(sigma).webp({ quality: 80 }).toBuffer();

  const guardado = AudioSticker.leerAudioSticker(hash);
  if (!guardado && !sticker.audioMessage) {
    return sock.sendMessage(groupJid, { sticker: borroso }, { quoted: msg });
  }
  const ogg = guardado ? guardado.ogg : await descargar(sticker.audioMessage, 'audio');
  const seconds = guardado ? guardado.seconds : (sticker.audioMessage.seconds || 1);
  await AudioSticker.enviarStickerConAudio(sock, groupJid, msg, borroso, ogg, seconds, animado);
}

async function borrarImagen({ sock, msg, groupJid, media, buffer, nivel }) {
  const entrada = buffer ?? await descargar(media, 'image');
  const salida = await sharp(entrada).blur(sigmaDe(nivel)).jpeg({ quality: 90 }).toBuffer();
  await sock.sendMessage(groupJid, { image: salida }, { quoted: msg });
}

async function borrarVideo({ sock, msg, groupJid, senderJid, senderPn, media, buffer, nivel, reply }) {
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
  const outPath = path.join(U.TMP_DIR, `${id}_out.mp4`);
  try {
    if (buffer) fs.writeFileSync(inPath, buffer);
    else await U.downloadMediaTo(media, 'video', inPath);
    const sigma = sigmaDe(nivel);
    // Desenfoque de la imagen (recodificada); el audio se copia sin tocar
    await ff.runFFmpeg([
      '-i', inPath, '-map', '0:v:0', '-map', '0:a?',
      '-vf', `gblur=sigma=${sigma},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
      '-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', outPath,
    ], '-');
    const video = fs.readFileSync(outPath);
    const exento = U.esDuenaPrincipal(senderJid, senderPn);
    if (!exento && video.length > LIMITE_VIDEO) return reply({ text: '⚠️ El vídeo borroso supera 16 MB.' });
    await sock.sendMessage(groupJid, { video, mimetype: 'video/mp4' }, { quoted: msg });
  } finally {
    for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

module.exports = {
  name: 'borroso',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    if (!NIVEL_VALIDO.test(args[0] || '')) return reply({ text: USO });
    const nivel = Number(args[0]);

    const citado = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = AudioSticker.obtenerStickerMessage(citado);
    try {
      if (sticker?.fileSha256 && (citado?.stickerMessage || citado?.audioStickerMessage)) {
        return await borrarSticker({ sock, msg, groupJid, sticker, nivel, reply });
      }

      const esVO = VO.esCitadaViewOnce(msg);
      const q = esVO ? await VO.citado(msg, groupJid, { incluirAudio: false }) : U.getQuotedMedia(msg);
      if (esVO && !q) return reply({ text: USO }); // interruptor apagado ⇒ ignoramos el view-once
      if (q?.type === 'image') return await borrarImagen({ sock, msg, groupJid, media: q.media, buffer: q.buffer, nivel });
      if (q?.type === 'video') {
        if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
        return await borrarVideo({ sock, msg, groupJid, senderJid, senderPn, media: q.media, buffer: q.buffer, nivel, reply });
      }
      return reply({ text: USO });
    } catch (e) {
      console.error('[BORROSO]', e);
      return reply({ text: '❌ No se pudo difuminar. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
