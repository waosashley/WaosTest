const { readFile, writeFile, mkdtemp, rm, rmdir } = require('node:fs/promises');
const { join } = require('node:path');
const { gunzipSync } = require('node:zlib');
const sharp = require('sharp');
const { runFFmpeg } = require('./ffmpeg');
const { TMP_DIR } = require('./utils');
const { retardos } = require('./lottie');

const SERVIDORES = new Set(['api.fstik.app', 'kkk.systema.ovh']);
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SEGUNDOS = 3;
const TAMANO = 256;
let motor;

async function descargar(url, signal) {
  const destino = new URL(url);
  if (destino.protocol !== 'https:' || destino.port || !SERVIDORES.has(destino.hostname)) {
    throw new Error('servidor de stickers no reconocido');
  }
  const res = await fetch(destino, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status}`);
  }
  const trozos = [];
  let bytes = 0;
  for await (const trozo of res.body) {
    bytes += trozo.length;
    if (bytes > MAX_BYTES) throw new Error('sticker demasiado grande');
    trozos.push(trozo);
  }
  return Buffer.concat(trozos, bytes);
}

async function webpDesdeVideo(buffer, signal, tamano = TAMANO, soloUno = false) {
  const dir = await mkdtemp(join(TMP_DIR, 'tsearch-'));
  const entrada = join(dir, 'sticker.webm');
  const salida = join(dir, 'sticker.webp');
  let detener;
  try {
    await writeFile(entrada, buffer);
    signal.throwIfAborted();
    await runFFmpeg([
      '-f', 'webm', '-c:v', 'libvpx-vp9', '-i', entrada, '-t', String(MAX_SEGUNDOS), '-an',
      '-vf', `fps=15,scale=${tamano}:${tamano}:force_original_aspect_ratio=decrease,format=yuva420p,pad=${tamano}:${tamano}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
      '-c:v', 'libwebp_anim', '-quality', '75', '-loop', '0', ...(soloUno ? ['-frames:v', '1'] : []), salida,
    ], '-', { prioridadBaja: true, onProceso: p => {
      detener = () => p.kill();
      signal.addEventListener('abort', detener, { once: true });
    } });
    return await readFile(salida);
  } finally {
    if (detener) signal.removeEventListener('abort', detener);
    await Promise.all([rm(entrada, { force: true }), rm(salida, { force: true })]);
    await rmdir(dir);
  }
}

async function cargarMotor() {
  const { DotLottie } = await import('@lottiefiles/dotlottie-web');
  const wasm = await readFile(require.resolve('@lottiefiles/dotlottie-web/dotlottie-player.wasm'));
  DotLottie.setWasmUrl(`data:application/wasm;base64,${wasm.toString('base64')}`);
  return DotLottie;
}

async function webpDesdeTgs(buffer, signal, soloUno = false) {
  const data = gunzipSync(buffer, { maxOutputLength: MAX_BYTES }).toString('utf8');
  const DotLottie = await (motor ??= cargarMotor());
  signal.throwIfAborted();
  const player = new DotLottie({ data, canvas: { width: TAMANO, height: TAMANO }, renderConfig: { devicePixelRatio: 1 } });
  try {
    await new Promise((resolve, reject) => {
      player.addEventListener('load', resolve);
      player.addEventListener('loadError', () => reject(new Error('no pude cargar la animación TGS')));
    });
    const duracion = Math.min(player.duration, MAX_SEGUNDOS);
    const cuadros = Math.ceil(duracion * 15);
    if (!Number.isFinite(cuadros) || cuadros < 1 || !Number.isFinite(player.totalFrames) || player.totalFrames < 1) {
      throw new Error('animación TGS vacía');
    }
    if (soloUno) {
      player.setFrame(player.totalFrames / 3);
      return await sharp(Buffer.from(player.buffer), { raw: { width: TAMANO, height: TAMANO, channels: 4 } }).webp().toBuffer();
    }
    const frames = [];
    for (let i = 0; i < cuadros; i++) {
      player.setFrame(i * player.totalFrames / (15 * player.duration));
      frames.push(Buffer.from(player.buffer));
    }
    return await sharp(Buffer.concat(frames), {
      raw: { width: TAMANO, height: TAMANO * cuadros, channels: 4, pageHeight: TAMANO },
    }).webp({ quality: 75, loop: 0, delay: retardos(cuadros, 1000 * duracion / cuadros) }).toBuffer();
  } finally {
    player.destroy();
  }
}

// convertirTgs: por defecto, el conversor ligero de este archivo. tamano: solo para los que son video.
async function prepararSticker(sticker, signal, convertirTgs = tgs => webpDesdeTgs(tgs, signal), tamano = TAMANO, soloUno = false) {
  let buffer = await descargar(sticker.url, signal);
  // fStik puede usar extensión .webp incluso cuando los bytes son WebM o TGS.
  if (buffer.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))) {
    buffer = await webpDesdeVideo(buffer, signal, tamano, soloUno);
  } else if (buffer[0] === 0x1f && buffer[1] === 0x8b) {
    buffer = await convertirTgs(buffer, signal);
  }
  const metadata = await sharp(buffer, { limitInputPixels: 4096 * 4096 }).metadata();
  if (!['webp', 'png', 'gif', 'jpeg'].includes(metadata.format)) throw new Error('formato de sticker no compatible');
  return { buffer, isAnimated: metadata.pages > 1, ...(sticker.emoji && { emojis: [sticker.emoji] }) };
}

// Un solo cuadro, para las miniaturas
const primerCuadro = async (sticker, signal) => (await prepararSticker(sticker, signal, tgs => webpDesdeTgs(tgs, signal, true), TAMANO, true)).buffer;

module.exports = { prepararSticker, primerCuadro };
