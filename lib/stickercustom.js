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

// Guarda la plantilla y registra el comando !cmd (null si no se detecta un globo)
async function agregar(cmd, buffer) {
  const interior = await detectarGlobo(buffer);
  if (!interior) return null;
  const archivo = `${cmd}.png`;
  fs.writeFileSync(path.join(CARPETA, archivo), await sharp(buffer).rotate().png().toBuffer());
  const registro = leerRegistro();
  registro[cmd] = { archivo, interior, creado: new Date().toISOString() };
  guardarRegistro(registro);
  return interior;
}

// Comando dinámico para !cmd registrado (null si no existe); lo usa index.js cuando no hay plugin con ese nombre
function buscar(comando) {
  const entrada = leerRegistro()[comando];
  if (!entrada) return null;
  return crearComandoGlobo(comando, entrada.archivo, { carpeta: CARPETA, interior: entrada.interior });
}

module.exports = { CARPETA, leerRegistro, guardarRegistro, detectarGlobo, agregar, buscar };
