// Stickers de WhatsApp para el chat del lienzo: los últimos que mandó cada persona que ya entró, quietos o en movimiento, con o sin audio.
// Se guardan en .bot-data/lienzo/stickers; el proceso del lienzo lleva las listas y borra los que ya no usa nadie.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const AdmZip = require('adm-zip');
const U = require('./utils');
const ff = require('./ffmpeg');
const AudioSticker = require('./audiosticker');
const { lottieAWebp } = require('./lottie');

const MAX_BYTES = 2e6, MAX_SEGUNDOS = 60;
const esWebp = b => b.length > 16 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';

// Los stickers animados nuevos de WhatsApp (.was) son un zip con una animación Lottie dentro
async function aWebp(b) {
  if (esWebp(b)) return b;
  if (b.length > MAX_BYTES || b.toString('latin1', 0, 2) !== 'PK') throw new Error('formato de sticker desconocido');
  const e = new AdmZip(b).getEntries().find(x => /(^|\/)animation\.json$/.test(x.entryName));
  if (!e || e.header.size > 20e6) throw new Error('sticker animado sin animación');
  return lottieAWebp(e.getData());
}

// A MP3, que lo leen todos los navegadores (los iPhone viejos no abren el OGG de WhatsApp)
async function aMp3(audio) {
  const base = path.join(U.TMP_DIR, `lienzo_${randomBytes(6).toString('hex')}`);
  try {
    await fs.promises.writeFile(`${base}.ogg`, audio);
    await ff.runFFmpeg(['-i', `${base}.ogg`, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-t', String(MAX_SEGUNDOS), '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', `${base}.mp3`], '-');
    return await fs.promises.readFile(`${base}.mp3`);
  } finally { for (const x of ['ogg', 'mp3']) await fs.promises.rm(`${base}.${x}`, { force: true }); }
}

const hechos = new Map(); // sticker de WhatsApp -> cómo quedó guardado, para no convertirlo cada vez
async function guardar(carpeta, mensaje, descargar) {
  const sticker = AudioSticker.obtenerStickerMessage(mensaje), sonido = AudioSticker.buscarAudioProfundo(mensaje), clave = [sticker, sonido].map(x => (x?.fileSha256 ? U.hashToHex(x.fileSha256) : '')).join();
  const ruta = (h, x) => path.join(carpeta, `${h}.${x}`), ya = hechos.get(clave); if (ya && fs.existsSync(ruta(ya.h, 'webp')) && (!ya.a || fs.existsSync(ruta(ya.h, 'mp3')))) { const t = new Date(); for (const x of ya.a ? ['webp', 'mp3'] : ['webp']) await fs.promises.utimes(ruta(ya.h, x), t, t); return ya; }
  const original = await descargar(), webp = await aWebp(original); if (webp.length > MAX_BYTES) throw new Error('el sticker pesa demasiado');
  // Si el audio falla, el sticker va igual, sin sonido
  const mp3 = await AudioSticker.oggDeStickerCitado(mensaje).then(r => r || AudioSticker.leerAudioSticker(U.sha256Hex(original))).then(r => r && aMp3(r.ogg)).catch(e => { console.error('[LIENZO] audio del sticker', e.message); return null; });
  const h = createHash('sha256').update(webp).update(mp3 || '').digest('hex').slice(0, 32); await fs.promises.mkdir(carpeta, { recursive: true });
  for (const [x, b] of [['webp', webp], ['mp3', mp3]]) if (b) { await fs.promises.writeFile(ruta(h, `${x}.tmp`), b); await fs.promises.rename(ruta(h, `${x}.tmp`), ruta(h, x)); }
  const r = { h, ...(mp3 && { a: 1 }) }; hechos.set(clave, r); if (hechos.size > 500) hechos.delete(hechos.keys().next().value); return r;
}

module.exports = { guardar, aWebp, aMp3 };
