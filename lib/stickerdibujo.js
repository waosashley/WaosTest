const sharp = require('sharp');

// Dibuja las plantillas de los stickers custom a partir de un diseño del editor web.
// Las posiciones y tamaños van en proporción a la plantilla (0 a 1).

const BLANCO = 245;
const COLOR = /^#[0-9a-f]{6}$/i;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

const ESTILO = {
  fuente: 'clasica', color: '#000000', borde: '#ffffff', grosor: 0, mayus: false, alinear: 'centro', vertical: 'centro',
  max: 240, interlinea: 1.2, margen: 0.045, media: 0.5, mediaArriba: false,
};
const DISENO = {
  tipo: 'globo', transparente: false, relleno: '#ffffff', linea: '#000000', nombre: 'arriba',
  capa: { x: 0.56, y: 0.12, w: 0.42, giro: 0, espejo: false, sinFondo: false, forma: 'circulo' },
  interior: { x: 0.0733, y: 0.09, w: 0.4067, h: 0.795 },
  estilo: ESTILO,
};
// Lo que hacía !scustom @usuario antes del editor
const CALIENTE = {
  ...DISENO, tipo: 'caliente',
  capa: { ...DISENO.capa, x: 0.64, y: 0.35, w: 0.34 },
  interior: { x: 0.07, y: 0.07, w: 0.42, h: 0.84 },
};

const num = (v, min, max, defecto) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defecto);
const una = (v, opciones, defecto) => (opciones.includes(v) ? v : defecto);
const color = (v, defecto) => (typeof v === 'string' && COLOR.test(v) ? v.toLowerCase() : defecto);

// Diseño completo y con todos los valores dentro de sus límites, venga lo que venga de la página
function normalizar(d, fuentes) {
  const tipo = una(d?.tipo, ['globo', 'completa', 'caliente'], 'globo');
  const base = tipo === 'caliente' ? CALIENTE : DISENO;
  const c = d?.capa || {}, i = d?.interior || {}, e = d?.estilo || {};
  const x = num(i.x, 0, 0.95, base.interior.x), y = num(i.y, 0, 0.95, base.interior.y);
  return {
    tipo, transparente: d?.transparente === true, relleno: color(d?.relleno, base.relleno), linea: color(d?.linea, base.linea),
    nombre: una(d?.nombre, ['arriba', 'abajo', 'no'], base.nombre),
    capa: {
      x: num(c.x, -1, 1, base.capa.x), y: num(c.y, -1, 1, base.capa.y), w: num(c.w, 0.03, 2, base.capa.w), giro: num(c.giro, -180, 180, 0),
      espejo: c.espejo === true, sinFondo: c.sinFondo === true, forma: una(c.forma, ['circulo', 'redondeado', 'cuadrado'], 'circulo'),
    },
    interior: { x, y, w: Math.min(1 - x, num(i.w, 0.05, 1, base.interior.w)), h: Math.min(1 - y, num(i.h, 0.05, 1, base.interior.h)) },
    estilo: {
      fuente: una(e.fuente, fuentes, ESTILO.fuente), color: color(e.color, ESTILO.color), borde: color(e.borde, ESTILO.borde),
      grosor: num(e.grosor, 0, 0.3, 0), mayus: e.mayus === true, alinear: una(e.alinear, ['izquierda', 'centro', 'derecha'], 'centro'),
      vertical: una(e.vertical, ['arriba', 'centro', 'abajo'], 'centro'), max: num(e.max, 20, 400, ESTILO.max),
      interlinea: num(e.interlinea, 0.8, 2, ESTILO.interlinea), margen: num(e.margen, 0, 0.2, ESTILO.margen),
      media: num(e.media, 0.2, 0.8, ESTILO.media), mediaArriba: e.mediaArriba === true,
    },
  };
}

// Fondo claro conectado al borde de la imagen (1 = fuera). Lo blanco de dentro del dibujo no cuenta.
function marcarFuera(data, W, H) {
  const fuera = new Uint8Array(W * H);
  const cola = new Int32Array(W * H);
  let n = 0;
  const probar = p => {
    if (fuera[p]) return;
    const i = p * 4;
    if (data[i + 3] > 16 && Math.min(data[i], data[i + 1], data[i + 2]) < BLANCO) return;
    fuera[p] = 1;
    cola[n++] = p;
  };
  for (let x = 0; x < W; x++) { probar(x); probar((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { probar(y * W); probar(y * W + W - 1); }
  while (n) {
    const p = cola[--n];
    const x = p % W;
    if (x > 0) probar(p - 1);
    if (x < W - 1) probar(p + 1);
    if (p >= W) probar(p - W);
    if (p < W * (H - 1)) probar(p + W);
  }
  return fuera;
}

const pegadoA = (fuera, p, W, radio) => {
  for (let dy = -radio; dy <= radio; dy++) for (let dx = -radio; dx <= radio; dx++) if (fuera[p + dy * W + dx]) return true;
  return false;
};

const leer = async imagen => {
  const { data, info } = await sharp(imagen).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, W: info.width, H: info.height };
};
const aPng = (data, W, H) => sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();

async function quitarFondo(imagen) {
  const { data, W, H } = await leer(imagen);
  const fuera = marcarFuera(data, W, H);
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    if (fuera[p]) data[i + 3] = 0;
    else if (pegadoA(fuera, p, W, 1)) data[i + 3] = Math.min(data[i + 3], (255 - Math.min(data[i], data[i + 1], data[i + 2])) / 80 * 255); // suaviza el borde
  }
  return aPng(data, W, H);
}

// Globo oficial (gris sobre blanco) con otros colores y, si se pide, sin el fondo de alrededor
async function pintarGlobo(base, { relleno, linea, transparente }) {
  const { data, W, H } = await leer(base);
  const fuera = marcarFuera(data, W, H);
  const dentro = rgb(relleno), trazo = rgb(linea);
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    const luz = data[i] / 255;
    const exterior = fuera[p] || (luz > 0 && pegadoA(fuera, p, W, 2));
    if (exterior && transparente) {
      for (let k = 0; k < 3; k++) data[i + k] = trazo[k];
      data[i + 3] = fuera[p] ? 0 : Math.round((1 - luz) * 255);
    } else {
      for (let k = 0; k < 3; k++) data[i + k] = Math.round(trazo[k] * (1 - luz) + (exterior ? 255 : dentro[k]) * luz);
    }
  }
  return aPng(data, W, H);
}

const FORMAS = {
  circulo: l => `<circle cx="${l / 2}" cy="${l / 2}" r="${l / 2}"/>`,
  redondeado: l => `<rect width="${l}" height="${l}" rx="${l * 0.18}"/>`,
};

// Personaje o foto ya colocado: capa para sharp.composite, o null si queda fuera de la plantilla
async function colocar(imagen, { capa, tipo }, W, H) {
  const ancho = Math.max(1, Math.round(capa.w * W));
  let img = sharp(imagen);
  if (tipo === 'caliente') {
    img = img.resize(ancho, ancho, { fit: 'cover' }).ensureAlpha();
    if (FORMAS[capa.forma]) img = img.composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${ancho}">${FORMAS[capa.forma](ancho)}</svg>`), blend: 'dest-in' }]);
  } else img = img.resize({ width: ancho }).ensureAlpha();
  let { data, info } = await img.png().toBuffer({ resolveWithObject: true });
  const centro = { x: capa.x * W + info.width / 2, y: capa.y * H + info.height / 2 };
  if (capa.espejo) data = await sharp(data).flop().toBuffer();
  if (capa.giro) ({ data, info } = await sharp(data).rotate(capa.giro, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true }));
  const x = Math.round(centro.x - info.width / 2), y = Math.round(centro.y - info.height / 2);
  const left = Math.max(0, x), top = Math.max(0, y);
  const width = Math.min(W, x + info.width) - left, height = Math.min(H, y + info.height) - top;
  if (width < 1 || height < 1) return null;
  return { input: await sharp(data).extract({ left: left - x, top: top - y, width, height }).toBuffer(), left, top };
}

// Plantilla terminada (PNG), lista para ponerle texto. dibujarTexto: capasDeTexto de lib/globo.
async function componer(diseno, { base, imagen, nombre = '', dibujarTexto }) {
  if (diseno.tipo === 'completa') {
    let img = await sharp(imagen).ensureAlpha().png().toBuffer();
    if (diseno.transparente) img = await quitarFondo(img);
    if (diseno.capa.espejo) img = await sharp(img).flop().toBuffer();
    return diseno.transparente ? img : sharp(img).flatten({ background: '#ffffff' }).png().toBuffer();
  }
  const { width: W, height: H } = await sharp(base).metadata();
  const capas = [];
  if (imagen) {
    const capa = await colocar(diseno.capa.sinFondo && diseno.tipo === 'globo' ? await quitarFondo(imagen) : imagen, diseno, W, H);
    if (capa) capas.push(capa);
  }
  if (diseno.tipo === 'caliente' && nombre && diseno.nombre !== 'no') {
    const { x, y, w } = diseno.capa;
    const lado = w * W, h = Math.round(lado * 0.2935);
    const arriba = diseno.nombre === 'arriba' ? y * H - h : y * H + lado;
    const bloque = { x: Math.round(x * W), y: Math.round(Math.max(0, Math.min(H - h, arriba))), w: Math.round(lado), h };
    capas.push(...await dibujarTexto(nombre, bloque, W, H, { ...diseno.estilo, alinear: 'centro', vertical: 'centro' }));
  }
  const lienzo = await sharp(await pintarGlobo(base, diseno)).composite(capas).png().toBuffer();
  return diseno.transparente ? lienzo : sharp(lienzo).flatten({ background: '#ffffff' }).png().toBuffer();
}

module.exports = { DISENO, CALIENTE, normalizar, quitarFondo, componer };
