const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const MAX_FOTOGRAMAS = 150;
const USO = 'Uso: responde a un vídeo con *!fotogramas*. Te envío un zip con un fotograma por segundo y el audio.';

// Audio completo del vídeo en Opus; null si no tiene pista de audio
async function extraerAudio(inPath, oggPath) {
  try {
    await ff.runFFmpeg(['-i', inPath, '-vn', '-map', '0:a:0?', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg', oggPath], '-', { prioridadBaja: true });
  } catch (e) {
    return null;
  }
  return fs.existsSync(oggPath) && fs.statSync(oggPath).size > 0 ? fs.readFileSync(oggPath) : null;
}

// Un fotograma por segundo, escalado a 720 px de ancho para que el zip no pese demasiado
async function extraerFotogramas(inPath, dirFotogramas) {
  await ff.runFFmpeg([
    '-i', inPath,
    '-vf', "fps=1,scale='min(720,iw)':-2",
    '-frames:v', String(MAX_FOTOGRAMAS),
    '-q:v', '4',
    path.join(dirFotogramas, 'fotograma_%03d.jpg'),
  ], '-', { prioridadBaja: true });
  return fs.readdirSync(dirFotogramas).filter(f => f.endsWith('.jpg')).sort();
}

module.exports = {
  name: 'fotogramas',
  public: true,
  run: async ({ sock, msg, groupJid, reply }) => {
    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'video') return reply({ text: USO });

    const id = crypto.randomBytes(6).toString('hex');
    const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
    const oggPath = path.join(U.TMP_DIR, `${id}_audio.ogg`);
    const dirFotogramas = path.join(U.TMP_DIR, `${id}_frames`);
    try {
      await reply({ text: '🎞️ Extrayendo fotogramas...' });
      await U.downloadMediaTo(q.media, 'video', inPath);
      fs.mkdirSync(dirFotogramas, { recursive: true });

      const fotogramas = await extraerFotogramas(inPath, dirFotogramas);
      if (!fotogramas.length) return reply({ text: '❌ No encontré fotogramas en ese vídeo.' });
      const ogg = await extraerAudio(inPath, oggPath);

      const zip = new AdmZip();
      for (const f of fotogramas) zip.addLocalFile(path.join(dirFotogramas, f), '', f);
      if (ogg) zip.addFile('audio.ogg', ogg);
      await sock.sendMessage(groupJid, {
        document: zip.toBuffer(),
        mimetype: 'application/zip',
        fileName: 'video_fotogramas.zip',
      }, { quoted: msg });
    } catch (e) {
      console.error('[FOTOGRAMAS]', e);
      return reply({ text: '❌ No se pudieron extraer los fotogramas. ' + String(e.message || e).slice(0, 120) });
    } finally {
      try { fs.unlinkSync(inPath); } catch (e) {}
      try { fs.unlinkSync(oggPath); } catch (e) {}
      fs.rmSync(dirFotogramas, { force: true, recursive: true });
    }
  },
};
