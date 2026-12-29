const { mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const { consultar } = require('../lib/stellarwa');
const { validarUrl } = require('../lib/http-publico');
const { bajarAudioYouTube, entradaYouTube, BLOQUEO } = require('../lib/youtube');
const U = require('../lib/utils');

const API = '/dl/youtubeplay';
let reservas = 0;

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
    dir = await mkdtemp(path.join(U.TMP_DIR, 'playaudio-'));
    const { audio, titulo } = await bajarAudioYouTube(entrada, dir, { etiqueta: 'PLAYAUDIO' });
    await reply({ audio: { url: audio }, mimetype: 'audio/mpeg', fileName: `${titulo}.mp3` });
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
