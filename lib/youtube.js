const { existsSync } = require('node:fs');
const { copyFile, mkdir, mkdtemp, rm, stat } = require('node:fs/promises');
const path = require('node:path');
const { correrYtdlp } = require('./media');
const U = require('./utils');

// yt-dlp actualizado en su propio entorno; si no existe se usa el del sistema.
const YTDLP = process.env.YTDLP_BIN || '/opt/yt-dlp-bot/bin/yt-dlp';
// Cookies de YouTube en formato Netscape, fuera del repositorio. Opcionales.
const COOKIES = process.env.YOUTUBE_COOKIES || '/root/youtube-cookies.txt';
const BLOQUEO = /not a bot|HTTP Error 429/i;

// yt-dlp para YouTube, común a !playaudio y !mp4. Prueba sin cookies y solo recurre a ellas si YouTube bloquea la IP.
async function ytdlpYouTube(argumentos, { timeout = 120_000, etiqueta = 'YOUTUBE' } = {}) {
  const binario = existsSync(YTDLP) ? YTDLP : 'yt-dlp';
  const cache = path.join(U.DATA_DIR, 'yt-dlp-cache');
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const comunes = [
    '--ignore-config', '--no-plugin-dirs', '--no-cookies-from-browser',
    '--cache-dir', cache, '--js-runtimes', 'node', '--no-playlist', '--no-progress',
    '--socket-timeout', '12', '--retries', '1', '--extractor-retries', '1',
  ];
  try {
    return await correrYtdlp(['--no-cookies', ...comunes, ...argumentos], timeout, binario);
  } catch (e) {
    if (!BLOQUEO.test(e.message)) throw e;
    if (!existsSync(COOKIES)) {
      console.error(`[${etiqueta}] YouTube bloqueó la IP y no hay cookies en ${COOKIES}`);
      throw e;
    }
  }
  // yt-dlp reescribe el archivo de cookies: se le da una copia que se borra al terminar.
  const dir = await mkdtemp(path.join(U.TMP_DIR, 'cookies-'));
  try {
    const copia = path.join(dir, 'cookies.txt');
    await copyFile(COOKIES, copia);
    return await correrYtdlp(['--cookies', copia, ...comunes, ...argumentos], timeout, binario);
  } catch (e) {
    if (BLOQUEO.test(e.message)) console.error(`[${etiqueta}] YouTube sigue bloqueando con cookies: probablemente caducaron, hay que renovarlas`);
    throw e;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(e => console.error(`[${etiqueta}]`, e.code));
  }
}

// Texto o enlace -> lo que se le pide a yt-dlp. Un enlace que no sea de un video de YouTube da null.
function entradaYouTube(texto, cuantos = 1) {
  if (!/^https?:\/\//i.test(texto)) return `ytsearch${cuantos}:${texto}`;
  let url;
  try { url = new URL(texto); } catch { return null; }
  if (url.username || url.password || url.port) return null;
  let id;
  if (url.hostname === 'youtu.be') id = /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
  if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(url.hostname)) {
    id = url.pathname === '/watch'
      ? url.searchParams.get('v')
      : /^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1];
  }
  return /^[\w-]{11}$/.test(id || '') ? `https://www.youtube.com/watch?v=${id}` : null;
}

const MAX_BYTES_AUDIO = 50 * 1024 * 1024;

// Baja a "dir" el mp3 de lo que devuelva entradaYouTube. → { audio: ruta, titulo }
async function bajarAudioYouTube(entrada, dir, { etiqueta, timeout = 120_000, maxSegundos = 2700 } = {}) {
  const stdout = await ytdlpYouTube([
    '--match-filter', `duration <= ${maxSegundos} & !is_live`, '--max-filesize', '50M',
    '-f', 'bestaudio', '-x', '--audio-format', 'mp3', '--audio-quality', '160K',
    '--no-simulate', '--print', 'after_move:%(title)s',
    '-o', path.join(dir, 'audio.%(ext)s'), '--', entrada,
  ], { timeout, etiqueta });
  const audio = path.join(dir, 'audio.mp3');
  const { size } = await stat(audio);
  if (!size || size > MAX_BYTES_AUDIO) throw new Error('Audio fuera del tamaño admitido.');
  return { audio, titulo: stdout.trim().split(/\r?\n/)[0].replace(/[/\\\x00-\x1f\x7f]/g, '_').slice(0, 100) || 'audio' };
}

module.exports = { ytdlpYouTube, entradaYouTube, bajarAudioYouTube, BLOQUEO, MAX_BYTES_AUDIO };
