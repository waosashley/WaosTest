const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const U = require('./utils');
const StickerBans = require('./stickerbans');

// Huella visual por contentHash: dHash + pHash sobre fondo blanco en escala de grises.
// Al comparar se prueban las 16 variantes (8 orientaciones, cada una también en negativo) de la imagen entrante,
// así cambiar el color, el fondo, voltearla, girarla o invertirla no basta para evadir el baneo.
const ARCHIVO = 'stickerVisual.json';
const DISTANCIA_DHASH = 6;   // de 64 bits
const DISTANCIA_PHASH = 8;   // de 64 bits

let huellas = U.loadJSON(ARCHIVO, {}); // { [contentHash]: { d: dhash, p: phash } }

const ORIENTACIONES = [
  s => s, s => s.rotate(90), s => s.rotate(180), s => s.rotate(270),
  s => s.flop(), s => s.flop().rotate(90), s => s.flop().rotate(180), s => s.flop().rotate(270),
  s => s.negate(), s => s.negate().rotate(90), s => s.negate().rotate(180), s => s.negate().rotate(270),
  s => s.negate().flop(), s => s.negate().flop().rotate(90), s => s.negate().flop().rotate(180), s => s.negate().flop().rotate(270),
];

function base(buf) {
  return sharp(buf).flatten({ background: '#ffffff' }).grayscale();
}

function bitsAHex(bits) {
  return bits.toString(16).padStart(16, '0');
}

async function dhashDe(buf, orientar) {
  const px = await orientar(base(buf)).resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits = (bits << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
    }
  }
  return bitsAHex(bits);
}

// pHash: DCT 2D de 32x32, se toman los 8x8 de menor frecuencia y se binariza por la mediana.
const N = 32;
const COS = Array.from({ length: N }, (_, u) => Array.from({ length: N }, (_, x) => Math.cos(Math.PI * (2 * x + 1) * u / (2 * N))));

async function phashDe(buf, orientar) {
  const px = await orientar(base(buf)).resize(N, N, { fit: 'fill' }).raw().toBuffer();
  const filas = new Float64Array(N * N);
  for (let y = 0; y < N; y++) for (let u = 0; u < N; u++) {
    let s = 0;
    for (let x = 0; x < N; x++) s += px[y * N + x] * COS[u][x];
    filas[y * N + u] = s;
  }
  const valores = [];
  for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
    let s = 0;
    for (let y = 0; y < N; y++) s += filas[y * N + u] * COS[v][y];
    valores.push(s);
  }
  const ordenados = [...valores].sort((a, b) => a - b);
  const mediana = ordenados[32];
  let bits = 0n;
  for (const v of valores) bits = (bits << 1n) | (v > mediana ? 1n : 0n);
  return bitsAHex(bits);
}

async function huellaDe(buf) {
  return { d: await dhashDe(buf, s => s), p: await phashDe(buf, s => s) };
}

async function huellasDeOrientaciones(buf) {
  return Promise.all(ORIENTACIONES.map(async o => ({ d: await dhashDe(buf, o), p: await phashDe(buf, o) })));
}

function distancia(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

function coincide(guardada, candidata) {
  return distancia(guardada.d, candidata.d) <= DISTANCIA_DHASH || distancia(guardada.p, candidata.p) <= DISTANCIA_PHASH;
}

async function registrar(contentHash, buf) {
  huellas[contentHash] = await huellaDe(buf);
  U.saveJSON(ARCHIVO, huellas);
}

function quitar(contentHash) {
  if (!huellas[contentHash]) return;
  delete huellas[contentHash];
  U.saveJSON(ARCHIVO, huellas);
}

// Devuelve todas las huellas de baneados que coinciden (un sticker puede parecerse a varios)
async function esBaneadoVisual(buf) {
  const claves = Object.keys(huellas).filter(k => typeof huellas[k] === 'object');
  if (!claves.length) return [];
  const candidatas = await huellasDeOrientaciones(buf);
  return claves.filter(k => candidatas.some(c => coincide(huellas[k], c)));
}

// Calcula la huella de los stickers baneados que aún no la tienen. Las entradas del formato antiguo (dHash en texto) se recalculan.
async function sincronizar() {
  for (const hash of StickerBans.todosLosBaneados()) {
    if (typeof huellas[hash] === 'object') continue;
    const fp = path.join(U.STICKERS_DIR, `${hash}.webp`);
    if (!fs.existsSync(fp)) continue;
    try { await registrar(hash, fs.readFileSync(fp)); } catch (e) { console.error('[STICKER-VISUAL]', hash.slice(0, 12), e.message); }
  }
}

module.exports = { registrar, quitar, esBaneadoVisual, sincronizar, huellaDe, distancia };
