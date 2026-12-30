const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createReadStream, createWriteStream } = require('node:fs');
const { mkdtemp, open, rm, stat } = require('node:fs/promises');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { promisify } = require('node:util');
const { consultar, esInapropiado } = require('../lib/stellarwa');
const { abrirHttp, limitarFlujo } = require('../lib/http-publico');
const { FFMPEG } = require('../lib/ffmpeg');
const Vistos = require('../lib/pin-vistos');
const U = require('../lib/utils');

const ejecutar = promisify(execFile);
const MAX_INTENTOS = 3;
const MAX_DESCARGAS = 6; // contando los que resultan ser un video ya enviado
const MAX_BYTES = 48 * 1024 * 1024;

async function descargar(url, archivo) {
  const signal = AbortSignal.timeout(20_000);
  const { res } = await abrirHttp(url, { headers: { Accept: 'video/*, application/octet-stream' }, signal });
  if (res.statusCode !== 200 || Number(res.headers['content-length']) > MAX_BYTES) {
    res.destroy();
    throw new Error('Descarga no disponible');
  }
  await pipeline(res, limitarFlujo(MAX_BYTES).flujo, createWriteStream(archivo), { signal });
}

async function formatoDe(archivo) {
  const fd = await open(archivo, 'r');
  try {
    const cabecera = Buffer.alloc(12);
    const { bytesRead } = await fd.read(cabecera, 0, cabecera.length, 0);
    if (bytesRead >= 8 && cabecera.toString('ascii', 4, 8) === 'ftyp') return 'mov';
    if (bytesRead >= 4 && cabecera.readUInt32BE(0) === 0x1a45dfa3) return 'matroska';
    throw new Error('El enlace no devolvió MP4 ni WebM');
  } finally {
    await fd.close();
  }
}

async function convertir(entrada, salida) {
  const formato = await formatoDe(entrada);
  await ejecutar(FFMPEG, ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error',
    '-xerror', '-abort_on', 'empty_output+empty_output_stream',
    '-protocol_whitelist', 'file', '-f', formato, '-threads', '2', '-i', entrada,
    '-map', '0:V:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1',
    '-filter_threads', '1', '-vf', "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
    '-threads', '2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', '-fs', String(MAX_BYTES),
    salida], { timeout: 60_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 });
  const { size } = await stat(salida);
  if (!size || size >= MAX_BYTES) throw new Error('Video fuera del tamaño admitido');
}

async function buscar(query) {
  const { json } = await consultar('/search/pinterestvideo', { query }, { timeoutMs: 20_000 });
  return (json?.data?.videos || []).filter(v => typeof v?.dl === 'string').sort(() => Math.random() - 0.5);
}
const clavesDe = v => [...new Set([v.id, v.pin, v.dl].filter(c => c && ['string', 'number'].includes(typeof c)).map(String))];

// El mismo video puede volver con otro enlace: se reconoce también por su contenido
async function huella(archivo) {
  const h = createHash('sha256');
  for await (const trozo of createReadStream(archivo)) h.update(trozo);
  return h.digest('hex');
}

let activos = 0;

module.exports = {
  name: 'pinvideo',
  public: true,
  segundoPlano: true,
  run: async ({ args, reply, groupJid }) => {
    const query = args.join(' ').trim();
    if (!query) return reply({ text: U.aPrefijo('❌ Uso: !pinvideo <búsqueda>.') });
    if (esInapropiado(query)) return reply({ text: '❌ Esa búsqueda no está permitida.' });
    if (!FFMPEG) return reply({ text: '❌ No está disponible el conversor de video.' });
    if (activos >= 2) return reply({ text: '❌ Ya estoy preparando otros videos. Inténtalo en un momento.' });

    activos++;
    let dir;
    try {
      const chat = `pinvideo|${groupJid}`;
      const { resultados: videos, repetidos } = await Vistos.elegir({ chat, query, cuantos: 1, buscar, clavesDe });
      if (!videos.length) return reply({ text: '❌ No encontré videos de Pinterest para esa búsqueda.' });
      dir = await mkdtemp(path.join(U.TMP_DIR, 'pinvideo-'));
      const entrada = path.join(dir, 'entrada');
      const salida = path.join(dir, 'video.mp4');
      let fallos = 0;
      for (const video of videos.slice(0, MAX_DESCARGAS)) {
        const claves = clavesDe(video);
        if (!repetidos && Vistos.visto(chat, claves)) continue; // otro !pinvideo a la vez se lo quedó
        Vistos.marcar(chat, claves);
        try {
          await descargar(video.dl, entrada);
          const contenido = await huella(entrada);
          if (!repetidos && Vistos.visto(chat, [contenido])) continue;
          await convertir(entrada, salida);
          const titulo = [repetidos && '🔁 Ya salieron todos los que encuentro de eso.', video.title].filter(Boolean).join('\n');
          await reply({ video: { url: salida }, mimetype: 'video/mp4', caption: titulo || undefined });
          Vistos.marcar(chat, [contenido]);
          return;
        } catch {
          if (!repetidos) Vistos.liberar(chat, claves);
          if (++fallos === MAX_INTENTOS) break;
        }
      }
      return reply({ text: '❌ Pinterest no devolvió ningún video que pudiera preparar para WhatsApp.' });
    } catch {
      return reply({ text: '❌ No pude buscar videos de Pinterest. Inténtalo más tarde.' });
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true }).catch(e => console.error('[PINVIDEO]', e.code));
      activos--;
    }
  },
};
