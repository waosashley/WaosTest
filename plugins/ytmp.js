const { existsSync } = require('node:fs');
const { copyFile, mkdir, mkdtemp, rm, stat } = require('node:fs/promises');
const path = require('node:path');
const { consultar } = require('../lib/stellarwa');
const { validarUrl } = require('../lib/http-publico');
const { correrYtdlp } = require('../lib/media');
const U = require('../lib/utils');

const API = '/dl/youtubeplay';
const TIMEOUT_AUDIO = 120_000;
const MAX_BYTES = 50 * 1024 * 1024;
// yt-dlp actualizado en su propio entorno; si no existe se usa el del sistema.
const YTDLP = process.env.YTDLP_BIN || '/opt/yt-dlp-bot/bin/yt-dlp';
// Cookies de YouTube en formato Netscape, fuera del repositorio. Opcionales.
const COOKIES = process.env.YOUTUBE_COOKIES || '/root/youtube-cookies.txt';
const BLOQUEO = /not a bot|HTTP Error 429/i;
let reservas = 0;

function entradaYouTube(texto) {
  if (!/^https?:\/\//i.test(texto)) return `ytsearch1:${texto}`;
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

// Prueba sin cookies y solo recurre a ellas si YouTube bloquea la IP.
async function descargarAudio(argumentos, dir) {
  const binario = existsSync(YTDLP) ? YTDLP : 'yt-dlp';
  try {
    return await correrYtdlp(['--no-cookies', ...argumentos], TIMEOUT_AUDIO, binario);
  } catch (e) {
    if (!BLOQUEO.test(e.message)) throw e;
    if (!existsSync(COOKIES)) {
      console.error(`[PLAYAUDIO] YouTube bloqueó la IP y no hay cookies en ${COOKIES}`);
      throw e;
    }
  }
  // yt-dlp reescribe el archivo de cookies: se le da una copia que se borra con la carpeta.
  const copia = path.join(dir, 'cookies.txt');
  await copyFile(COOKIES, copia);
  try {
    return await correrYtdlp(['--cookies', copia, ...argumentos], TIMEOUT_AUDIO, binario);
  } catch (e) {
    if (BLOQUEO.test(e.message)) console.error('[PLAYAUDIO] YouTube sigue bloqueando con cookies: probablemente caducaron, hay que renovarlas');
    throw e;
  }
}

async function reproducirAudio({ args, reply }) {
  const texto = args.join(' ').trim();
  if (!texto) return reply({ text: U.aPrefijo('Uso: *!playaudio <nombre o enlace de YouTube>*') });
  const entrada = entradaYouTube(texto);
  if (!entrada) return reply({ text: '❌ Usa un enlace a un video de YouTube o busca por nombre.' });
  const params = entrada.startsWith('https://') ? { url: entrada } : { query: texto };

  let info;
  try {
    const { json } = await consultar(API, { ...params, type: 'mp3' }, { timeoutMs: 15_000 });
    const pista = json?.result;
    const url = pista?.dl && validarUrl(pista.dl);
    if (!url || /\.mp4$/i.test(pista.fileName || '')) throw new Error('La API no devolvió audio válido.');
    await reply({ audio: { url }, mimetype: 'audio/mpeg', fileName: pista.fileName || 'audio.mp3' });
    info = pista;
  } catch {}
  if (info) {
    return reply({ text: `🎬 *${info.title}*\n📺 ${info.channel} · ⏱️ ${info.duration}s · ${info.quality}` });
  }

  if (reservas >= 2) return reply({ text: '❌ La API no respondió y ya hay dos descargas en curso. Inténtalo en un momento.' });
  reservas++;
  let dir;
  try {
    const cache = path.join(U.DATA_DIR, 'yt-dlp-cache');
    await mkdir(cache, { recursive: true, mode: 0o700 });
    dir = await mkdtemp(path.join(U.TMP_DIR, 'playaudio-'));
    const stdout = await descargarAudio([
      '--ignore-config', '--no-plugin-dirs', '--no-cookies-from-browser',
      '--cache-dir', cache, '--js-runtimes', 'node', '--no-playlist', '--no-progress',
      '--socket-timeout', '12', '--retries', '1', '--extractor-retries', '1',
      '--match-filter', 'duration <= 2700 & !is_live', '--max-filesize', '50M',
      '-f', 'bestaudio', '-x', '--audio-format', 'mp3', '--audio-quality', '160K',
      '--no-simulate', '--print', 'after_move:%(title)s',
      '-o', path.join(dir, 'audio.%(ext)s'), '--', entrada,
    ], dir);
    const audio = path.join(dir, 'audio.mp3');
    const { size } = await stat(audio);
    if (!size || size > MAX_BYTES) throw new Error('Audio fuera del tamaño admitido.');
    const titulo = stdout.trim().split(/\r?\n/)[0].replace(/[/\\\x00-\x1f\x7f]/g, '_').slice(0, 100);
    await reply({ audio: { url: audio }, mimetype: 'audio/mpeg', fileName: `${titulo || 'audio'}.mp3` });
  } catch (e) {
    console.error('[PLAYAUDIO]', e.message);
    if (BLOQUEO.test(e.message)) {
      return reply({ text: '❌ Stellarwa falló y YouTube está bloqueando al bot. El dueño debe añadir o renovar las cookies de YouTube.' });
    }
    return reply({ text: '❌ No pude descargar el audio ni con Stellarwa ni con yt-dlp. Prueba con otro video público.' });
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(e => console.error('[PLAYAUDIO]', e.code));
    reservas--;
  }
}

async function descargarVideo({ args, reply }) {
  const texto = args.join(' ').trim();
  if (!texto) return reply({ text: 'Uso: *!ytmp4 <nombre o enlace>*' });

  const params = /^https?:\/\//i.test(texto) ? { url: texto, type: 'mp4' } : { query: texto, type: 'mp4' };
  try {
    const { json } = await consultar(API, params);
    const video = json?.result;
    if (!video?.dl) throw new Error('la API no devolvió el archivo');
    await reply({ text: `🎬 *${video.title}*\n📺 ${video.channel} · ⏱️ ${video.duration}s · ${video.quality}` });
    if (/\.mp4$/i.test(video.fileName || '')) {
      await reply({ video: { url: video.dl }, mimetype: 'video/mp4', fileName: video.fileName });
    } else {
      await reply({ text: '⚠️ La API devolvió audio para este video; lo envío como audio.' });
      await reply({ audio: { url: video.dl }, mimetype: 'audio/mpeg', fileName: video.fileName || 'audio.mp3' });
    }
  } catch (e) {
    console.error('[YTMP4]', e.message);
    await reply({ text: `❌ !ytmp4 falló: ${e.message}` });
  }
}

module.exports = [
  { name: 'ytmp3', aliases: ['ytplay', 'playaudio'], public: true, segundoPlano: true, run: reproducirAudio },
  { name: 'ytmp4', public: true, run: descargarVideo },
];
