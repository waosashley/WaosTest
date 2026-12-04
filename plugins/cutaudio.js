const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const USO = 'Uso: responde a un audio con:\n' +
  '*!cutaudio 00:25 01:20* → recorta del segundo 25 al 1:20\n' +
  '*!cut 00:25* → quita solo el inicio (hasta el final)\n' +
  'Formatos: ss, mm:ss o hh:mm:ss (ej. 90 o 1:30).';

// Acepta "90", "1:30", "01:02:03" o "1.5". Devuelve segundos o null si no es válido
function parseTiempo(texto) {
  if (!texto) return null;
  if (/^\d+(\.\d+)?$/.test(texto)) return Number(texto);
  const partes = texto.split(':');
  if (partes.length < 2 || partes.length > 3) return null;
  if (!partes.every(p => /^\d+(\.\d+)?$/.test(p))) return null;
  const nums = partes.map(Number);
  const resto = nums.slice(1);
  if (resto.some(n => n >= 60)) return null;
  return nums.reduce((total, n) => total * 60 + n, 0);
}

module.exports = {
  parseTiempo,
  name: 'cutaudio',
  public: true,
  aliases: ['ca', 'cut'],
  run: async ({ sock, msg, groupJid, args, reply }) => {
    if (args.length < 1 || args.length > 2) return reply({ text: USO });

    const inicio = parseTiempo(args[0]);
    const fin = args.length === 2 ? parseTiempo(args[1]) : null;
    if (inicio === null || (args.length === 2 && fin === null)) return reply({ text: USO });
    if (fin !== null && fin <= inicio) {
      return reply({ text: '⚠️ El tiempo final debe ser mayor que el inicial.' });
    }

    const q = U.getQuotedMedia(msg);
    if (!q || (q.type !== 'audio' && q.type !== 'video')) return reply({ text: USO });

    const id = crypto.randomBytes(6).toString('hex');
    const extension = q.type === 'video' ? '.mp4' : U.audioExtFromMime(q.media.mimetype);
    const inPath = path.join(U.TMP_DIR, `${id}_in${extension}`);
    const outPath = path.join(U.TMP_DIR, `${id}_out.ogg`);
    try {
      await U.downloadMediaTo(q.media, q.type, inPath);
      // -ss y -t como opciones de salida permiten recortar con precisión; sin -t se llega hasta el final
      const recorte = ['-ss', String(inicio)];
      if (fin !== null) recorte.push('-t', String(fin - inicio));
      await ff.runFFmpeg([
        '-i', inPath, '-vn', ...recorte,
        '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1',
        '-f', 'ogg', outPath,
      ], '-');
      await sock.sendMessage(groupJid, {
        audio: fs.readFileSync(outPath),
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
      }, { quoted: msg });
    } catch (e) {
      console.error('[CUTAUDIO]', e);
      return reply({ text: '❌ No se pudo cortar el audio. ' + String(e.message || e).slice(0, 120) });
    } finally {
      for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
    }
  },
};
