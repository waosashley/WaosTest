const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const U = require('./utils');
const SC = require('./stickercustom');
const Dibujo = require('./stickerdibujo');

// Avatares para el logo de las páginas: la cara de un personaje del bot o de un sticker hecho con !scustom, sin su globo.
const PERSONAJES = ['ashppieglobo.png', 'cloe.png', 'keniaglobo.png', 'mkenia.png', 'punkyglobo.png', 'saoriglobo.png', 'veronicaglobo.png'];
const TRABAJO = 800, LADO = 512, MINIMO = 0.01;
const hechas = new Map(); // clave -> Promise<Buffer|null>

// Quita el globo (la mancha que contiene la zona de texto) y se queda con la mancha más grande: el personaje
async function recortar(imagen, interior) {
  const { data, info: { width: W, height: H } } = await sharp(imagen).resize(TRABAJO, TRABAJO, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const mancha = new Int32Array(W * H).fill(-1);
  const fuera = Dibujo.marcarFuera(data, W, H);
  const pila = [], manchas = [];
  for (let o = 0; o < W * H; o++) {
    if (fuera[o] || mancha[o] >= 0) continue;
    const m = { n: 0, x0: W, x1: 0, y0: H, y1: 0 };
    mancha[o] = manchas.push(m) - 1;
    pila.push(o);
    while (pila.length) {
      const p = pila.pop(), x = p % W, y = (p - x) / W;
      m.n++;
      m.x0 = Math.min(m.x0, x); m.x1 = Math.max(m.x1, x); m.y0 = Math.min(m.y0, y); m.y1 = Math.max(m.y1, y);
      for (const [q, dentro] of [[p - 1, x > 0], [p + 1, x < W - 1], [p - W, y > 0], [p + W, y < H - 1]]) {
        if (dentro && !fuera[q] && mancha[q] < 0) { mancha[q] = mancha[o]; pila.push(q); }
      }
    }
  }
  const globo = interior ? mancha[Math.round((interior.y + interior.h / 2) * H) * W + Math.round((interior.x + interior.w / 2) * W)] : -1;
  let cual = -1;
  manchas.forEach((m, i) => { if (i !== globo && m.n > (manchas[cual]?.n || W * H * MINIMO)) cual = i; });
  if (cual < 0) return null;
  for (let p = 0; p < W * H; p++) if (mancha[p] !== cual) data[p * 4 + 3] = 0;
  // Cuadrado del ancho del personaje desde arriba: así se ve la cara
  const { x0, x1, y0, y1 } = manchas[cual], ancho = x1 - x0 + 1, borde = Math.round(ancho * 0.12), lado = ancho + borde * 2;
  const alto = Math.min(y1 - y0 + 1, lado - borde);
  const figura = await sharp(data, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: x0, top: y0, width: ancho, height: alto }).png().toBuffer();
  const lienzo = await sharp({ create: { width: lado, height: lado, channels: 3, background: '#ffffff' } }).composite([{ input: figura, left: borde, top: Math.max(borde, Math.round((lado - alto) / 2)) }]).png().toBuffer();
  return sharp(lienzo).resize(LADO, LADO).webp({ quality: 88 }).toBuffer();
}

async function deSticker(cmd, { diseno, interior }) {
  const capa = SC.leerImagen(cmd, 'capa');
  if (diseno?.tipo !== 'globo') return recortar(fs.readFileSync(SC.rutaPlantilla(cmd)), interior);
  if (!capa) return null;
  // Se vuelve a dibujar sin globo ni fondo, así solo sale la parte del personaje que ya se ve en el sticker
  const solo = { ...diseno, fondo: { ...diseno.fondo, tipo: 'nada' }, globo: { ...diseno.globo, forma: 'ninguno' } };
  return recortar(await Dibujo.componer(solo, { capa }), null);
}

// Imagen al azar (webp) o null. creados: incluir los stickers hechos con !scustom
async function alAzar(creados) {
  const opciones = PERSONAJES.map(a => [a, () => recortar(fs.readFileSync(path.join(U.PLANTILLAS_DIR, a)), Dibujo.INTERIOR)]);
  if (creados) for (const [cmd, e] of Object.entries(SC.leerRegistro())) opciones.push([`${cmd}:${JSON.stringify(e)}`, () => deSticker(cmd, e)]);
  while (opciones.length) {
    const [[clave, hacer]] = opciones.splice(Math.floor(Math.random() * opciones.length), 1);
    if (!hechas.has(clave)) {
      if (hechas.size >= 100) hechas.delete(hechas.keys().next().value);
      hechas.set(clave, (async () => hacer())().catch(e => { console.error('[CARAS]', e.message); return null; }));
    }
    const cara = await hechas.get(clave);
    if (cara) return cara;
  }
  return null;
}

module.exports = { alAzar, recortar, deSticker, PERSONAJES };
