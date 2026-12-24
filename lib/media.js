const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const MAX_SEGUNDOS = 45 * 60;

// Solo una descarga a la vez para no llenar el disco.
let ocupado = false;

// Módulo ESM de TheMystic-Bot-MD (ver lib/ytmusic.mjs); se carga bajo demanda desde CommonJS.
let ytm = null;
async function cargarYtm() {
  ytm ??= await import('./ytmusic.mjs');
  return ytm;
}

function videoIdDe(consulta) {
  const m = consulta.match(/(?:[?&]v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

async function correrYtdlp(args, timeout, binario = 'yt-dlp') {
  try {
    const { stdout } = await execFileAsync(binario, args, { timeout, maxBuffer: 50 * 1024 * 1024 });
    return stdout;
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error('yt-dlp no está instalado en el servidor.');
    if (e.killed) throw new Error('La descarga tardó demasiado y se canceló.');
    const detalle = String(e.stderr || e.message || '').split('\n').filter(l => l.includes('ERROR')).pop() || 'error desconocido';
    throw new Error(detalle.replace(/^.*ERROR:\s*/, '').slice(0, 200));
  }
}

// Busca o lee la info del video (yt-search, con respaldo de yt-dlp en ytmusic.mjs).
async function obtenerInfo(lib, consulta, tipo) {
  const id = videoIdDe(consulta);
  const info = id
    ? await lib.getVideoInfo(id)
    : await lib.searchMusic(consulta.trim(), tipo === 'audio' ? 'songs' : 'videos');
  if (!info?.videoId) throw new Error('No encontré resultados para esa búsqueda.');
  if (info.duration?.seconds > MAX_SEGUNDOS) {
    throw new Error(`El contenido dura más de 45 minutos (${info.duration.timestamp}).`);
  }
  return info;
}

function formatTiempo(seg) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = Math.floor(seg % 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function formatPeso(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Ejecuta una descarga completa: info, buffer, etiquetado (MP3) y envío. Solo una a la vez.
// enviar(buffer, mimetype, detalles) recibe el archivo ya en memoria.
async function procesar(consulta, tipo, enviar) {
  if (ocupado) throw new Error('Ya hay una descarga en curso, espera a que termine.');
  ocupado = true;
  try {
    const lib = await cargarYtm();
    const info = await obtenerInfo(lib, consulta, tipo);
    const res = tipo === 'audio'
      ? await lib.getAudioBuffer(info.videoId)
      : await lib.getVideoBuffer(info.videoId);
    let buffer = res.buffer;
    if (tipo === 'audio') {
      buffer = await lib.tagAudioMp3(buffer, res.mimeType, {
        title: info.title, artist: info.author?.name, thumbnail: info.thumbnail, url: info.url,
      });
    }
    const detalles = [
      `Nombre del video: ${info.title || 'Sin título'}`,
      `Nombre del canal: ${info.author?.name || 'Desconocido'}`,
      `Tiempo: ${info.duration?.timestamp || '?'}`,
      `Peso: ${formatPeso(buffer.length)}`,
    ].join('\n');
    await enviar(buffer, res.mimeType, detalles);
  } finally {
    ocupado = false;
  }
}

module.exports = { procesar, formatTiempo, formatPeso, correrYtdlp };
