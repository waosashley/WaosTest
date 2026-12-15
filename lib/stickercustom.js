const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const U = require('./utils');
const crearComandoGlobo = require('./globo');

const CARPETA = path.join(U.DATA_DIR, 'stickercustom');
const REGISTRO = 'stickercustom.json';
if (!fs.existsSync(CARPETA)) fs.mkdirSync(CARPETA, { recursive: true });

const leerRegistro = () => U.loadJSON(REGISTRO, {});
const guardarRegistro = registro => U.saveJSON(REGISTRO, registro);

function vecinos(p, W, H) {
  const x = p % W;
  const y = (p - x) / W;
  const res = [];
  if (x > 0) res.push(p - 1);
  if (x < W - 1) res.push(p + 1);
  if (y > 0) res.push(p - W);
  if (y < H - 1) res.push(p + W);
  return res;
}

// Área blanca cerrada del globo, en proporción a la imagen (null si no hay ninguna).
// El blanco conectado al borde es fondo exterior y se descarta.
async function detectarGlobo(buffer) {
  const { data, info } = await sharp(buffer).rotate().resize({ width: 600, height: 600, fit: 'inside' })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels } = info;
  const N = W * H;

  const blanco = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const i = p * channels;
    blanco[p] = data[i] >= 230 && data[i + 1] >= 230 && data[i + 2] >= 230 ? 1 : 0;
  }

  const fuera = new Uint8Array(N);
  const cola = [];
  const marcarFuera = p => {
    if (blanco[p] && !fuera[p]) { fuera[p] = 1; cola.push(p); }
  };
  for (let x = 0; x < W; x++) { marcarFuera(x); marcarFuera((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { marcarFuera(y * W); marcarFuera(y * W + W - 1); }
  while (cola.length) {
    for (const q of vecinos(cola.pop(), W, H)) marcarFuera(q);
  }

  const visto = new Uint8Array(N);
  let mejor = null;
  for (let s = 0; s < N; s++) {
    if (!blanco[s] || fuera[s] || visto[s]) continue;
    const pila = [s];
    visto[s] = 1;
    const c = { n: 0, minX: W, maxX: 0, minY: H, maxY: 0 };
    while (pila.length) {
      const p = pila.pop();
      const x = p % W;
      const y = (p - x) / W;
      c.n++;
      c.minX = Math.min(c.minX, x); c.maxX = Math.max(c.maxX, x);
      c.minY = Math.min(c.minY, y); c.maxY = Math.max(c.maxY, y);
      for (const q of vecinos(p, W, H)) {
        if (blanco[q] && !fuera[q] && !visto[q]) { visto[q] = 1; pila.push(q); }
      }
    }
    if (!mejor || c.n > mejor.n) mejor = c;
  }
  if (!mejor || mejor.n < N * 0.05) return null;
  return {
    x: mejor.minX / W,
    y: mejor.minY / H,
    w: (mejor.maxX - mejor.minX + 1) / W,
    h: (mejor.maxY - mejor.minY + 1) / H,
  };
}

const esRojo = (data, i) => data[i] >= 180 && data[i + 1] <= 110 && data[i + 2] <= 110;

// Rectángulo rojo dibujado en la plantilla (null si no hay uno). Su borde marca el límite del texto y se borra de la imagen guardada.
async function analizarRojo(buffer) {
  const { data, info } = await sharp(buffer).rotate().flatten({ background: '#ffffff' })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels } = info;
  const N = W * H;

  const rojo = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (esRojo(data, p * channels)) rojo[p] = 1;
  }

  // Manchas rojas conectadas: solo cuenta la que forma un marco, así el rojo del personaje no se confunde con el rectángulo
  const etiqueta = new Int32Array(N);
  let ganador = null;
  let ultimaEtiqueta = 0;
  for (let s = 0; s < N; s++) {
    if (!rojo[s] || etiqueta[s]) continue;
    const id = ++ultimaEtiqueta;
    const pila = [s];
    etiqueta[s] = id;
    let minX = W, maxX = -1, minY = H, maxY = -1;
    while (pila.length) {
      const p = pila.pop();
      const x = p % W;
      const y = (p - x) / W;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx;
          if (rojo[q] && !etiqueta[q]) { etiqueta[q] = id; pila.push(q); }
        }
      }
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (w < W * 0.05 || h < H * 0.05) continue;

    // Los cuatro lados del rectángulo deben estar casi todos en rojo de esta mancha
    const fraccion = pts => pts.filter(([x, y]) => etiqueta[y * W + x] === id).length / pts.length;
    const lados = [
      Array.from({ length: w }, (_, k) => [minX + k, minY]),
      Array.from({ length: w }, (_, k) => [minX + k, maxY]),
      Array.from({ length: h }, (_, k) => [minX, minY + k]),
      Array.from({ length: h }, (_, k) => [maxX, minY + k]),
    ];
    if (!lados.every(l => fraccion(l) >= 0.6)) continue;
    if (!ganador || w * h > ganador.w * ganador.h) ganador = { id, minX, maxX, minY, maxY, w, h };
  }
  if (!ganador) return null;
  const { id, minX, maxX, minY, maxY, w, h } = ganador;

  // Se borra el trazo rojo y su borde suavizado (JPEG) en una banda alrededor del rectángulo
  const mitadX = Math.round((minX + maxX) / 2);
  let grosor = 0;
  while (minY + grosor <= maxY && etiqueta[(minY + grosor) * W + mitadX] === id) grosor++;
  const banda = Math.max(6, grosor + 4);
  for (let p = 0; p < N; p++) {
    const x = p % W;
    const y = (p - x) / W;
    const enBanda = x >= minX - banda && x <= maxX + banda && y >= minY - banda && y <= maxY + banda
      && !(x > minX + banda && x < maxX - banda && y > minY + banda && y < maxY - banda);
    if (!enBanda) continue;
    const i = p * channels;
    const r = data[i];
    if (etiqueta[p] === id || (r >= 150 && r - Math.max(data[i + 1], data[i + 2]) >= 20)) {
      data[i] = data[i + 1] = data[i + 2] = 255;
    }
  }
  const png = await sharp(data, { raw: { width: W, height: H, channels } }).png().toBuffer();
  return {
    interior: { x: minX / W, y: minY / H, w: w / W, h: h / H },
    png,
  };
}

// Interior del globo y plantilla lista para guardar: usa el rectángulo rojo si existe; si no, el área blanca
async function analizarPlantilla(buffer) {
  const rojo = await analizarRojo(buffer);
  if (rojo) return { ...rojo, origen: 'rojo' };
  const interior = await detectarGlobo(buffer);
  if (!interior) return null;
  return { interior, png: await sharp(buffer).rotate().png().toBuffer(), origen: 'blanco' };
}

// Guarda la plantilla y registra el comando !cmd (null si no se detecta un globo)
async function agregar(cmd, buffer) {
  const analisis = await analizarPlantilla(buffer);
  if (!analisis) return null;
  const archivo = `${cmd}.png`;
  fs.writeFileSync(path.join(CARPETA, archivo), analisis.png);
  const registro = leerRegistro();
  registro[cmd] = { archivo, interior: analisis.interior, rojo: analisis.origen === 'rojo', creado: new Date().toISOString() };
  guardarRegistro(registro);
  return analisis.interior;
}

// Comando dinámico para !cmd registrado (null si no existe); lo usa index.js cuando no hay plugin con ese nombre
function buscar(comando) {
  const entrada = leerRegistro()[comando];
  if (!entrada) return null;
  return crearComandoGlobo(comando, entrada.archivo, { carpeta: CARPETA, interior: entrada.interior, maxima: !!entrada.rojo });
}

module.exports = { CARPETA, leerRegistro, guardarRegistro, detectarGlobo, analizarPlantilla, agregar, buscar };
