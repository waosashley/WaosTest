const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

const TTL = 10 * 60 * 1000;
const LIMITE_AUDIO = 16 * 1024 * 1024;
const VOLUMEN_POR_DEFECTO = 100;
const USO = 'Uso: responde a un audio con *!mezclar <volumen 0-100>* (primero) y luego responde al segundo audio con *!mezclar <volumen 0-100>*. Los dos audios se superponen a la vez.';

// Primer audio pendiente por "grupo:usuario": { buffer, extension, volumen, ts }
const pendientes = new Map();

function pendienteVigente(clave) {
  const p = pendientes.get(clave);
  if (p && Date.now() - p.ts < TTL) return p;
  pendientes.delete(clave);
  return null;
}

// Devuelve el volumen 0-100 indicado, el valor por defecto si no se escribe, o null si no es válido
function leerVolumen(args) {
  const texto = (args || []).find(a => !a.startsWith('@'));
  if (texto === undefined) return VOLUMEN_POR_DEFECTO;
  if (!/^\d{1,3}$/.test(texto)) return null;
  const valor = Number(texto);
  return valor <= 100 ? valor : null;
}

async function descargarBuffer(media, extension) {
  const archivo = path.join(U.TMP_DIR, `mezclar_${crypto.randomBytes(6).toString('hex')}${extension}`);
  try {
    await U.downloadMediaTo(media, 'audio', archivo);
    return fs.readFileSync(archivo);
  } finally {
    try { fs.unlinkSync(archivo); } catch (e) {}
  }
}

// Ajusta el volumen de cada audio y los mezcla en uno solo, con la duración del más largo
async function mezclar(primero, segundo) {
  const id = crypto.randomBytes(6).toString('hex');
  const rutas = [
    path.join(U.TMP_DIR, `${id}_1${primero.extension}`),
    path.join(U.TMP_DIR, `${id}_2${segundo.extension}`),
  ];
  const salida = path.join(U.TMP_DIR, `${id}_out.ogg`);
  const filtro = `[0:a]volume=${primero.volumen / 100}[a0];[1:a]volume=${segundo.volumen / 100}[a1];` +
    '[a0][a1]amix=inputs=2:duration=longest:normalize=0[a]';
  try {
    fs.writeFileSync(rutas[0], primero.buffer);
    fs.writeFileSync(rutas[1], segundo.buffer);
    await ff.runFFmpeg([
      '-i', rutas[0], '-i', rutas[1],
      '-filter_complex', filtro, '-map', '[a]',
      '-c:a', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000',
      '-f', 'ogg', salida,
    ], '-');
    return fs.readFileSync(salida);
  } finally {
    for (const f of [...rutas, salida]) { try { fs.unlinkSync(f); } catch (e) {} }
  }
}

module.exports = {
  name: 'mezclar',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'audio') return reply({ text: USO });
    const volumen = leerVolumen(args);
    if (volumen === null) return reply({ text: '⚠️ El volumen debe ser un número entre 0 y 100.\n' + USO });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    const clave = `${groupJid}:${senderJid}`;
    const extension = U.audioExtFromMime(q.media.mimetype);
    const buffer = await descargarBuffer(q.media, extension).catch(e => {
      console.error('[MEZCLAR] descarga', e.message);
      return null;
    });
    if (!buffer) return reply({ text: '❌ No pude descargar el audio citado.' });
    if (!U.esDuenaPrincipal(senderJid, senderPn) && buffer.length > LIMITE_AUDIO) return reply({ text: '⚠️ Ese audio es demasiado grande (máx. 16 MB).' });

    const primero = pendienteVigente(clave);
    if (!primero) {
      pendientes.set(clave, { buffer, extension, volumen, ts: Date.now() });
      return reply({ text: `🎚️ Primer audio guardado (volumen ${volumen}). Responde al segundo audio con *!mezclar <volumen>*.` });
    }

    pendientes.delete(clave);
    try {
      const ogg = await mezclar(primero, { buffer, extension, volumen });
      await sock.sendMessage(groupJid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[MEZCLAR]', e);
      return reply({ text: '❌ No pude mezclar los audios. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
