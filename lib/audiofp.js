const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');

const execFileAsync = promisify(execFile);

// Huella por picos del espectrograma (estilo Shazam): sobrevive a recodificaciones y cambios de volumen.
const RATE = 8000;
const N = 512;          // ventana FFT (64 ms)
const HOP = 128;        // salto entre ventanas (16 ms)
const PICOS_POR_FRAME = 4;
const FANOUT = 5;       // pares por pico ancla
const MAX_DT = 40;      // distancia máxima entre picos (en frames)
const MIN_PARES = 60;   // por debajo de esto no hay huella fiable
const MIN_COINCIDENCIAS = 25;
const RATIO_COINCIDENCIA = 0.25;

const ARCHIVO = 'audiofp.json'; // { [fileSha]: [[clave, frame], ...] }

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

// Espectrograma de magnitudes con ventana de Hann: un array por frame.
function espectrograma(muestras) {
  const ventana = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
  const frames = [];
  for (let inicio = 0; inicio + N <= muestras.length; inicio += HOP) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = muestras[inicio + i] * ventana[i];
    fft(re, im);
    const mag = new Float64Array(N / 2);
    for (let k = 0; k < N / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
    frames.push(mag);
  }
  return frames;
}

// Picos más fuertes por frame: máximos locales por encima de un umbral relativo.
function picos(frames) {
  const anclas = [];
  frames.forEach((mag, t) => {
    const max = Math.max(...mag);
    if (max <= 0) return;
    const candidatos = [];
    for (let k = 2; k < mag.length - 1; k++) {
      if (mag[k] > mag[k - 1] && mag[k] >= mag[k + 1] && mag[k] > max * 0.1) candidatos.push({ k, m: mag[k] });
    }
    candidatos.sort((a, b) => b.m - a.m).slice(0, PICOS_POR_FRAME).forEach(c => anclas.push({ t, f: c.k }));
  });
  return anclas;
}

// Pares (ancla, destino) codificados como clave "f1|f2|dt" con el frame del ancla.
function huellaDeMuestras(muestras) {
  const anclas = picos(espectrograma(muestras));
  const pares = [];
  for (let i = 0; i < anclas.length; i++) {
    let usados = 0;
    for (let j = i + 1; j < anclas.length && usados < FANOUT; j++) {
      const dt = anclas[j].t - anclas[i].t;
      if (dt === 0) continue;
      if (dt > MAX_DT) break;
      pares.push([`${anclas[i].f}|${anclas[j].f}|${dt}`, anclas[i].t]);
      usados++;
    }
  }
  return pares.length >= MIN_PARES ? pares : [];
}

// Mejor desfase de tiempo entre dos huellas: si muchas claves coinciden con el mismo desfase, es el mismo sonido.
function coincide(huellaA, huellaB) {
  if (!huellaA?.length || !huellaB?.length) return { match: false, votos: 0, base: 0 };
  const porClave = new Map();
  for (const [k, t] of huellaA) {
    if (!porClave.has(k)) porClave.set(k, []);
    porClave.get(k).push(t);
  }
  const desfases = new Map();
  let mejor = 0;
  for (const [k, t] of huellaB) {
    for (const s of porClave.get(k) || []) {
      const d = t - s;
      const n = (desfases.get(d) || 0) + 1;
      desfases.set(d, n);
      if (n > mejor) mejor = n;
    }
  }
  const base = Math.min(huellaA.length, huellaB.length);
  return { match: mejor >= MIN_COINCIDENCIAS && mejor >= RATIO_COINCIDENCIA * base, votos: mejor, base };
}

// Decodifica cualquier audio (ogg, mp3, m4a...) a PCM mono de 8 kHz con ffmpeg.
async function pcmDe(buffer) {
  const id = crypto.randomBytes(6).toString('hex');
  const entrada = path.join(U.TMP_DIR, `fp_${id}.bin`);
  try {
    fs.writeFileSync(entrada, buffer);
    const { stdout } = await execFileAsync('ffmpeg', ['-v', 'error', '-i', entrada, '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    const muestras = new Float32Array(stdout.length >> 1);
    for (let i = 0; i < muestras.length; i++) muestras[i] = stdout.readInt16LE(i * 2) / 32768;
    return muestras;
  } finally {
    try { fs.unlinkSync(entrada); } catch (e) {}
  }
}

async function huellaDeAudio(buffer) {
  return huellaDeMuestras(await pcmDe(buffer));
}

// Huella de un audioMessage recibido (lo descarga de WhatsApp).
async function huellaDeMedia(audioMessage) {
  const stream = await downloadContentFromMessage(audioMessage, 'audio');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return huellaDeAudio(Buffer.concat(chunks));
}

function leerHuella(id) {
  return U.loadJSON(ARCHIVO, {})[id] || null;
}

function guardarHuella(id, huella) {
  const todas = U.loadJSON(ARCHIVO, {});
  todas[id] = huella;
  U.saveJSON(ARCHIVO, todas);
}

module.exports = { huellaDeMuestras, huellaDeAudio, huellaDeMedia, coincide, leerHuella, guardarHuella };
