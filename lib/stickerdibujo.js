const sharp = require('sharp');
const Globos = require('../panel/globos');

// Dibuja las plantillas de los stickers custom a partir de un diseño del editor web. Las formas están en panel/globos.js.
// Las posiciones y tamaños van en proporción a la plantilla (0 a 1).

const BLANCO = 245;
const COLOR = /^#[0-9a-f]{6}$/i;

const RELLENO = { tipo: 'color', color: '#ffffff', color2: '#ffd0dc', escala: 1 };
const ESTILO = {
  fuente: 'clasica', color: '#000000', borde: '#ffffff', grosor: 0, mayus: false, alinear: 'centro', vertical: 'centro',
  max: 240, interlinea: 1.2, margen: 0.03, media: 0.5, mediaArriba: false, sola: null,
};
const DISENO = {
  tipo: 'globo', lienzo: 'cuadrado', transparente: false,
  globo: { forma: 'redondo', x: 0.05, y: 0.04, w: 0.9, h: 0.42, linea: '#000000', grosor: 0.008, sombra: false, relleno: RELLENO, cola: { tipo: 'punta', x: 0.52, y: 0.57 } },
  fondo: { ...RELLENO, tipo: 'nada' },
  capa: { x: 0.25, y: 0.5, w: 0.5, giro: 0, espejo: false, sinFondo: false, delante: false },
  estilo: ESTILO,
};
const INTERIOR = { x: 0.0733, y: 0.09, w: 0.4067, h: 0.795 };

const num = (v, min, max, defecto) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defecto);
const una = (v, opciones, defecto) => (typeof v === 'string' && Object.hasOwn(opciones, v) ? v : defecto);
const color = (v, defecto) => (typeof v === 'string' && COLOR.test(v) ? v.toLowerCase() : defecto);
const opciones = (...o) => Object.fromEntries(o.map(k => [k, 1]));
const relleno = (r, base, sinNada) => ({
  tipo: una(r?.tipo === 'nada' && sinNada ? null : r?.tipo, Globos.RELLENOS, base.tipo), color: color(r?.color, base.color), color2: color(r?.color2, base.color2), escala: num(r?.escala, 0.5, 2.5, 1),
});

// Diseño completo y con todos los valores dentro de sus límites, venga lo que venga de la página.
// tipo 'completa': imagen entera con su propio globo (los stickers de antes del editor); solo tiene zona de texto.
function normalizar(d, fuentes) {
  const e = d?.estilo || {}, c = d?.capa || {}, g = d?.globo || {}, q = g.cola || {};
  const estilo = {
    fuente: una(e.fuente, fuentes, ESTILO.fuente), color: color(e.color, ESTILO.color), borde: color(e.borde, ESTILO.borde),
    grosor: num(e.grosor, 0, 0.3, 0), mayus: e.mayus === true, alinear: una(e.alinear, opciones('izquierda', 'centro', 'derecha'), 'centro'),
    vertical: una(e.vertical, opciones('arriba', 'centro', 'abajo'), 'centro'), max: num(e.max, 20, 400, ESTILO.max),
    interlinea: num(e.interlinea, 0.8, 2, ESTILO.interlinea), margen: num(e.margen, 0, 0.2, ESTILO.margen),
    media: num(e.media, 0.2, 0.8, ESTILO.media), mediaArriba: e.mediaArriba === true,
    // Sitio de la foto respondida cuando va sin texto, medido desde la zona del texto (así sigue al globo); null: la ocupa entera
    sola: e.sola && typeof e.sola === 'object' ? { x: num(e.sola.x, -20, 20, 0), y: num(e.sola.y, -20, 20, 0), w: num(e.sola.w, 0.01, 20, 1), h: num(e.sola.h, 0.01, 20, 1) } : null,
  };
  const caja = (o, base, minimo) => {
    const x = num(o?.x, 0, 1 - minimo, base.x), y = num(o?.y, 0, 1 - minimo, base.y);
    return { x, y, w: Math.min(1 - x, num(o?.w, minimo, 1, base.w)), h: Math.min(1 - y, num(o?.h, minimo, 1, base.h)) };
  };
  if (d?.tipo === 'completa') {
    return { tipo: 'completa', transparente: d.transparente === true, capa: { espejo: c.espejo === true }, interior: caja(d.interior, INTERIOR, 0.05), estilo };
  }
  const base = DISENO.globo;
  const globo = {
    forma: una(g.forma, Globos.FORMAS, base.forma), ...caja(g, base, 0.1), linea: color(g.linea, base.linea), grosor: num(g.grosor, 0, 0.03, base.grosor), sombra: g.sombra === true,
    relleno: relleno(g.relleno, base.relleno, true), cola: { tipo: una(q.tipo, Globos.COLAS, base.cola.tipo), x: num(q.x, 0, 1, base.cola.x), y: num(q.y, 0, 1, base.cola.y) },
  };
  return {
    tipo: 'globo', lienzo: una(d?.lienzo, Globos.LIENZOS, DISENO.lienzo), globo, fondo: relleno(d?.fondo, DISENO.fondo),
    capa: {
      x: num(c.x, -1, 1, DISENO.capa.x), y: num(c.y, -1, 1, DISENO.capa.y), w: num(c.w, 0.03, 2, DISENO.capa.w), giro: num(c.giro, -180, 180, 0),
      espejo: c.espejo === true, sinFondo: c.sinFondo === true, delante: c.delante === true,
    },
    interior: Globos.interior(globo), estilo,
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

// ¿Las cuatro esquinas son de un blanco opaco? Entonces casi seguro es un dibujo con el fondo sin quitar
async function tieneFondoBlanco(imagen) {
  const { data, W, H } = await leer(imagen);
  return [0, W - 1, (H - 1) * W, H * W - 1].every(p => data[p * 4 + 3] > 250 && Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) >= BLANCO);
}

// Personaje ya colocado: capa para sharp.composite, o null si queda fuera
async function colocar(imagen, capa, W, H) {
  const ancho = Math.max(1, Math.round(capa.w * W));
  let { data, info } = await sharp(imagen).resize({ width: ancho }).ensureAlpha().png().toBuffer({ resolveWithObject: true });
  const centro = { x: capa.x * W + info.width / 2, y: capa.y * H + info.height / 2 };
  if (capa.espejo) data = await sharp(data).flop().toBuffer();
  if (capa.giro) ({ data, info } = await sharp(data).rotate(capa.giro, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true }));
  const x = Math.round(centro.x - info.width / 2), y = Math.round(centro.y - info.height / 2);
  const left = Math.max(0, x), top = Math.max(0, y);
  const width = Math.min(W, x + info.width) - left, height = Math.min(H, y + info.height) - top;
  if (width < 1 || height < 1) return null;
  return { input: await sharp(data).extract({ left: left - x, top: top - y, width, height }).toBuffer(), left, top };
}

const vacio = (W, H) => sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
const medidas = ({ lienzo }) => Globos.LIENZOS[lienzo].slice(1);

// Plantilla terminada (PNG), lista para ponerle texto. diseno: normalizado. imagenes: { capa, globo, fondo }
async function componer(diseno, imagenes) {
  if (diseno.tipo === 'completa') {
    let img = await sharp(imagenes.capa).ensureAlpha().png().toBuffer();
    if (diseno.transparente) img = await quitarFondo(img);
    if (diseno.capa.espejo) img = await sharp(img).flop().toBuffer();
    return diseno.transparente ? img : sharp(img).flatten({ background: '#ffffff' }).png().toBuffer();
  }
  const [W, H] = medidas(diseno);
  const href = {};
  for (const [ranura, r] of [['globo', diseno.globo.relleno], ['fondo', diseno.fondo]]) {
    if (r.tipo === 'imagen' && imagenes[ranura]) href[ranura] = `data:image/png;base64,${(await sharp(imagenes[ranura]).resize(W, H, { fit: 'inside', withoutEnlargement: true }).png().toBuffer()).toString('base64')}`;
  }
  const svg = async texto => (texto ? { input: await sharp(Buffer.from(texto), { unlimited: true }).png().toBuffer(), left: 0, top: 0 } : null);
  const { capa } = diseno;
  const personaje = imagenes.capa && await colocar(capa.sinFondo ? await quitarFondo(imagenes.capa) : imagenes.capa, capa, W, H);
  const globo = await svg(Globos.globo(diseno, W, H, href));
  const capas = [await svg(Globos.fondo(diseno, W, H, href)), ...(capa.delante ? [globo, personaje] : [personaje, globo])].filter(Boolean);
  return sharp(await vacio(W, H)).composite(capas).png().toBuffer();
}

module.exports = { DISENO, INTERIOR, marcarFuera, normalizar, quitarFondo, tieneFondoBlanco, vacio, medidas, componer };
