const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const U = require('./utils');

// Huella visual (dHash 64 bits) por contentHash. El SHA del .webp cambia con el autor (EXIF) y la recompresión; la huella no.
const ARCHIVO = 'stickerVisual.json';
const DISTANCIA_MAXIMA = 6;

let huellas = U.loadJSON(ARCHIVO, {});

async function dhash(buf) {
  const px = await sharp(buf).grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits = (bits << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}

function distancia(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

async function registrar(contentHash, buf) {
  huellas[contentHash] = await dhash(buf);
  U.saveJSON(ARCHIVO, huellas);
}

function quitar(contentHash) {
  if (!huellas[contentHash]) return;
  delete huellas[contentHash];
  U.saveJSON(ARCHIVO, huellas);
}

async function esBaneadoVisual(buf) {
  if (!Object.keys(huellas).length) return null;
  const h = await dhash(buf);
  return Object.keys(huellas).find(k => distancia(huellas[k], h) <= DISTANCIA_MAXIMA) || null;
}

// Calcula la huella de los stickers baneados que aún no la tienen (p. ej. baneados antes de existir esta función)
async function sincronizar() {
  for (const hash of Object.keys(U.bannedStickers)) {
    if (huellas[hash]) continue;
    const fp = path.join(U.STICKERS_DIR, `${hash}.webp`);
    if (!fs.existsSync(fp)) continue;
    try { await registrar(hash, fs.readFileSync(fp)); } catch (e) { console.error('[STICKER-VISUAL]', hash.slice(0, 12), e.message); }
  }
}

module.exports = { registrar, quitar, esBaneadoVisual, sincronizar, dhash, distancia };
