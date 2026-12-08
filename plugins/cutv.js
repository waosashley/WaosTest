const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { parseTiempo } = require('./cutaudio');

const USO = 'Uso: responde a un vídeo con:\n' +
  '*!cutv 00:25 01:20* → recorta del segundo 25 al 1:20\n' +
  '*!cutv 00:25* → quita solo el inicio (hasta el final)\n' +
  'Formatos: ss, mm:ss o hh:mm:ss (ej. 90 o 1:30).';
const LIMITE_VIDEO = 16 * 1024 * 1024;

let pendientes = 0;
let cola = Promise.resolve();

const HITOS = [0, 25, 50, 75, 100];
const barra = (pct) => {
  const llenos = Math.round(pct / 5);
  return `🎬 Recortando vídeo\n[${'█'.repeat(llenos)}${'░'.repeat(20 - llenos)}] ${pct}%`;
};

async function procesar({ sock, msg, groupJid, q, inicio, fin, reply, exento }) {
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
  const outPath = path.join(U.TMP_DIR, `${id}_out.mp4`);
  const progreso = await reply({ text: barra(0) });
  let hitoActual = 0;
  const actualizar = async (pct) => {
    const hito = HITOS.filter(h => h <= pct).pop();
    if (hito <= hitoActual) return;
    hitoActual = hito;
    await sock.sendMessage(groupJid, { text: barra(hito), edit: progreso.key }).catch(() => {});
  };
  try {
    await U.downloadMediaTo(q.media, 'video', inPath);
    const recorte = ['-ss', String(inicio)];
    if (fin !== null) recorte.push('-t', String(fin - inicio));
    await ff.runFFmpeg([
      '-i', inPath, ...recorte,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart',
      '-f', 'mp4', outPath,
    ], '-', {
      prioridadBaja: true,
      onProgreso: (segundos, duracionEntrada) => {
        const total = fin !== null ? fin - inicio : duracionEntrada - inicio;
        if (total > 0) actualizar(Math.min(99, Math.floor((segundos / total) * 100))).catch(() => {});
      },
    });
    const video = fs.readFileSync(outPath);
    if (!exento && video.length > LIMITE_VIDEO) {
      return reply({ text: '⚠️ El vídeo recortado supera 16 MB. Usa un tramo más corto.' });
    }
    await sock.sendMessage(groupJid, { text: barra(100), edit: progreso.key }).catch(() => {});
    await sock.sendMessage(groupJid, { video, mimetype: 'video/mp4', caption: '✅ Video listo' }, { quoted: msg });
  } catch (e) {
    console.error('[CUTV]', e);
    return reply({ text: '❌ No se pudo cortar el vídeo. ' + String(e.message || e).slice(0, 120) });
  } finally {
    for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

module.exports = {
  name: 'cutv',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    if (args.length < 1 || args.length > 2) return reply({ text: USO });

    const inicio = parseTiempo(args[0]);
    const fin = args.length === 2 ? parseTiempo(args[1]) : null;
    if (inicio === null || (args.length === 2 && fin === null)) return reply({ text: USO });
    if (fin !== null && fin <= inicio) {
      return reply({ text: '⚠️ El tiempo final debe ser mayor que el inicial.' });
    }

    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'video') return reply({ text: USO });

    // Cola: cada vídeo espera a que termine el anterior para no saturar el servidor
    if (pendientes > 0) reply({ text: `⏳ Tu vídeo está en cola (${pendientes} delante).` });
    pendientes++;
    const exento = U.esDuenaPrincipal(senderJid, senderPn);
    const tarea = cola.then(() => procesar({ sock, msg, groupJid, q, inicio, fin, reply, exento }));
    cola = tarea.catch(() => {});
    try {
      await tarea;
    } finally {
      pendientes--;
    }
  },
};
