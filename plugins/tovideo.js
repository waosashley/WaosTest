const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const AudioSticker = require('../lib/audiosticker');
const sharp = require('sharp');

const execFileAsync = promisify(execFile);
const USO = 'Uso: responde a un sticker con *!tovideo*';
// El MP4 no tiene transparencia: se recorta a la zona visible y el fondo es negro, para que las franjas transparentes no salgan blancas
async function areaVisible(archivo) {
  const { data, info } = await sharp(archivo, { animated: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.pageHeight || info.height;
  // Unión de la caja de todos los fotogramas (apilados verticalmente en el buffer), para que el recorte no cambie
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let p = 0; p < data.length / 4; p++) {
    if (data[p * 4 + 3] === 0) continue;
    const x = p % W;
    const y = Math.floor(p / W) % H;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return { ancho: W, alto: H, x: 0, y: 0 };
  const par = n => n + (n % 2);
  const ancho = Math.min(W, par(x1 - x0 + 1));
  const alto = Math.min(H, par(y1 - y0 + 1));
  return { ancho, alto, x: Math.min(x0, W - ancho), y: Math.min(y0, H - alto) };
}

const filtroVisible = ({ ancho, alto, x, y }) =>
  `[0:v]format=rgba,crop=${ancho}:${alto}:${x}:${y},fps=30[fg];color=c=black:s=${ancho}x${alto}:r=30[fondo];[fondo][fg]overlay=shortest=1,format=yuv420p[v]`;

// Convierte un sticker en vídeo MP4. Si tiene sonido, el vídeo lo lleva completo:
// un sticker animado se repite hasta que acabe el audio y uno estático se muestra durante todo el audio.
module.exports = {
  name: 'tovideo',
  aliases: ['tomp4'],
  public: true,
  run: async ({ sock, msg, groupJid, reply }) => {
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = AudioSticker.obtenerStickerMessage(quoted);
    if (!sticker?.fileSha256) return reply({ text: USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    const id = crypto.randomBytes(6).toString('hex');
    const webpPath = path.join(U.TMP_DIR, `${id}_in.webp`);
    const gifPath = path.join(U.TMP_DIR, `${id}_in.gif`);
    const oggPath = path.join(U.TMP_DIR, `${id}_in.ogg`);
    const outPath = path.join(U.TMP_DIR, `${id}_out.mp4`);
    try {
      const webp = await U.downloadStickerBuffer(sticker);
      const audio = await AudioSticker.oggDeStickerCitado(quoted);
      const animado = AudioSticker.esWebpAnimado(webp);
      // ffmpeg no puede leer webp animado (su decoder libwebp_anim no está en todas las builds): se pasa por GIF
      if (animado) fs.writeFileSync(gifPath, await sharp(webp, { animated: true }).gif().toBuffer());
      else fs.writeFileSync(webpPath, webp);

      const entrada = animado ? gifPath : webpPath;
      const area = await areaVisible(entrada);
      const args = ['-y'];
      if (!animado) args.push('-loop', '1');
      else if (audio) args.push('-stream_loop', '-1');
      args.push('-i', entrada, '-filter_complex', filtroVisible(area));
      if (audio) {
        fs.writeFileSync(oggPath, audio.ogg);
        args.push('-i', oggPath, '-map', '[v]', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '128k', '-shortest');
      } else {
        args.push('-map', '[v]');
        if (!animado) args.push('-t', '3');
      }
      args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-f', 'mp4', outPath);

      await execFileAsync(ff.FFMPEG, args);
      await sock.sendMessage(groupJid, { video: fs.readFileSync(outPath), mimetype: 'video/mp4' }, { quoted: msg });
    } catch (e) {
      console.error('[TOVIDEO]', e);
      return reply({ text: '❌ No se pudo convertir el sticker en vídeo.' });
    } finally {
      for (const f of [webpPath, gifPath, oggPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
    }
  },
};
