// Convierte animaciones Lottie (.json, .lottie o .tgs) en stickers animados WebP.
const fs = require('fs');
const os = require('os');
const { gunzipSync } = require('zlib');
const { spawn } = require('child_process');

const MAX_ENTRADA = 5 * 1024 * 1024;
const MAX_ABIERTO = 30 * 1024 * 1024;
const MAX_STICKER = 900 * 1024;
const MAX_SEGUNDOS = 10;
const TAMANO = 512;
const LIMITE_MS = 90000;
// De más fluido y nítido a más ligero: se queda con el primero que quepa.
const INTENTOS = [[30, 80], [25, 70], [20, 60], [15, 50], [12, 35], [8, 25]];

// sharp necesita un retardo por cuadro: con un solo número, del segundo en adelante pone 100 ms.
const retardos = (cuadros, ms) => Array.from({ length: cuadros }, (_, i) => Math.round((i + 1) * ms) - Math.round(i * ms));

// Devuelve lo que entiende el reproductor: el texto JSON o el .lottie (un zip) tal cual.
function abrir(entrada) {
  if (entrada.length > MAX_ENTRADA) throw new Error('el archivo pesa demasiado');
  if (entrada[0] === 0x50 && entrada[1] === 0x4b) {
    const AdmZip = require('adm-zip');
    let entradas;
    try { entradas = new AdmZip(entrada).getEntries(); } catch { throw new Error('el archivo está dañado'); }
    if (entradas.reduce((n, e) => n + e.header.size, 0) > MAX_ABIERTO) throw new Error('el archivo pesa demasiado');
    if (!entradas.some(e => e.entryName === 'manifest.json')) throw new Error('ese archivo no es una animación Lottie');
    return entrada.buffer.slice(entrada.byteOffset, entrada.byteOffset + entrada.length);
  }
  let datos = entrada;
  if (entrada[0] === 0x1f && entrada[1] === 0x8b) {
    try { datos = gunzipSync(entrada, { maxOutputLength: MAX_ABIERTO }); } catch { throw new Error('el archivo está dañado'); }
  }
  let json;
  try { json = JSON.parse(datos.toString('utf8').replace(/^\uFEFF/, '')); } catch { throw new Error('ese archivo no es una animación Lottie'); }
  if (!Array.isArray(json?.layers) || !(json.op > json.ip) || !(json.fr > 0)) throw new Error('ese archivo no es una animación Lottie');
  return JSON.stringify(json);
}

async function convertir(entrada, maxBytes) {
  const data = abrir(entrada);
  const sharp = require('sharp');
  const { DotLottie } = await import('@lottiefiles/dotlottie-web');
  const wasm = fs.readFileSync(require.resolve('@lottiefiles/dotlottie-web/dotlottie-player.wasm'));
  DotLottie.setWasmUrl(`data:application/wasm;base64,${wasm.toString('base64')}`);
  const player = new DotLottie({ data, canvas: { width: TAMANO, height: TAMANO }, renderConfig: { devicePixelRatio: 1 } });
  await new Promise((resolve, reject) => {
    player.addEventListener('load', resolve);
    player.addEventListener('loadError', () => reject(new Error('no pude abrir la animación')));
  });
  const { duration, totalFrames } = player;
  if (!(duration > 0) || !(totalFrames > 0)) throw new Error('la animación está vacía');
  const segundos = Math.min(duration, MAX_SEGUNDOS);
  for (const [fps, quality] of INTENTOS) {
    const cuadros = Math.max(1, Math.round(segundos * fps));
    const frames = [];
    for (let i = 0; i < cuadros; i++) {
      player.setFrame(Math.min(totalFrames - 0.01, i * totalFrames / (fps * duration)));
      frames.push(Buffer.from(player.buffer));
    }
    if (!frames.some(f => f.some(v => v))) throw new Error('la animación sale en blanco (puede usar efectos que no sé dibujar)');
    const webp = await sharp(Buffer.concat(frames), {
      raw: { width: TAMANO, height: TAMANO * cuadros, channels: 4, pageHeight: TAMANO }, limitInputPixels: false,
    }).webp({ quality, loop: 0, delay: retardos(cuadros, 1000 / fps) }).toBuffer();
    if (webp.length <= maxBytes) return webp;
  }
  throw new Error('la animación es demasiado compleja para un sticker');
}

// Va en otro proceso: dibujar una animación pesada pararía el bot, y así también se puede cortar si se alarga.
function lottieAWebp(entrada, { maxBytes = MAX_STICKER, signal } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [__filename, String(maxBytes)], { timeout: LIMITE_MS, killSignal: 'SIGKILL', signal });
    try { os.setPriority(p.pid, 10); } catch {}
    const trozos = [];
    let err = '';
    p.stdout.on('data', d => trozos.push(d));
    p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    p.stdin.on('error', () => {});
    p.on('error', reject);
    p.on('close', (c, senal) => {
      if (c === 0 && trozos.length) return resolve(Buffer.concat(trozos));
      reject(new Error(senal ? 'la animación tarda demasiado en convertirse' : err.match(/^LOTTIE: (.+)$/m)?.[1] || 'no pude convertir la animación'));
    });
    p.stdin.end(entrada);
  });
}

if (require.main === module) {
  convertir(fs.readFileSync(0), Number(process.argv[2])).then(webp => {
    process.stdout.write(webp, () => process.exit(0));
  }).catch(e => { console.error(`LOTTIE: ${e.message}`); process.exit(1); });
}

module.exports = { retardos, lottieAWebp, abrir, MAX_ENTRADA };
