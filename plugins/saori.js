const path = require('path');
const sharp = require('sharp');
const { aSticker } = require('../lib/sticker');

const IMAGEN = path.join(__dirname, '..', 'data', 'saori.png');
const LIENZO = 900;
const ALTO_PERSONAJE = 780;
// Punto relativo al personaje (ancho, alto) donde apunta la cola: cara de la chica
const CARA = { x: 0.27, y: 0.25 };
const GLOBO = { x: 20, y: 40, w: 330, h: LIENZO - 80 };
const FUENTE = 36;
const INTERLINEA = 48;
const MARGEN = 22;
const MAX_CARACTERES = 13;
const MAX_LINEAS = 15;

function escapar(texto) {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Parte el texto en líneas cortas; si no cabe en MAX_LINEAS, termina la última con "…"
function envolver(texto) {
  const lineas = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/)) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (candidata.length <= MAX_CARACTERES) {
      actual = candidata;
    } else {
      if (actual) lineas.push(actual);
      actual = palabra.slice(0, MAX_CARACTERES);
    }
  }
  if (actual) lineas.push(actual);
  if (lineas.length > MAX_LINEAS) {
    lineas.length = MAX_LINEAS;
    lineas[MAX_LINEAS - 1] = lineas[MAX_LINEAS - 1].slice(0, MAX_CARACTERES - 1) + '…';
  }
  return lineas;
}

// Globo alto a la izquierda; la cola sale de su borde derecho y apunta a la cara
function globo(texto, cara) {
  const textos = envolver(texto).map((linea, i) =>
    `<text x="${GLOBO.x + MARGEN}" y="${GLOBO.y + MARGEN + FUENTE + i * INTERLINEA}" font-family="sans-serif" font-size="${FUENTE}" font-weight="bold" fill="black">${escapar(linea)}</text>`
  ).join('');
  const bordeX = GLOBO.x + GLOBO.w - 2;
  const cola = `<polygon points="${bordeX},${GLOBO.y + 70} ${cara.x},${cara.y} ${bordeX},${GLOBO.y + 210}" fill="white" stroke="black" stroke-width="6" stroke-linejoin="round"/>`;
  return `<svg width="${LIENZO}" height="${LIENZO}" xmlns="http://www.w3.org/2000/svg">
    ${cola}
    <rect x="${GLOBO.x}" y="${GLOBO.y}" width="${GLOBO.w}" height="${GLOBO.h}" rx="40" fill="white" stroke="black" stroke-width="6"/>
    ${textos}
  </svg>`;
}

module.exports = {
  name: 'saori',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!saori <texto>*' });

    try {
      const { data, info } = await sharp(IMAGEN)
        .trim()
        .resize({ height: ALTO_PERSONAJE })
        .png()
        .toBuffer({ resolveWithObject: true });
      const left = LIENZO - info.width;
      const top = LIENZO - info.height;
      const cara = { x: left + info.width * CARA.x, y: top + info.height * CARA.y };
      const png = await sharp({ create: { width: LIENZO, height: LIENZO, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
        .composite([
          { input: Buffer.from(globo(texto, cara)), top: 0, left: 0 },
          { input: data, top, left },
        ])
        .png()
        .toBuffer();
      return reply({ sticker: await aSticker(png) });
    } catch (e) {
      console.error('[SAORI]', e.message);
      await reply({ text: `❌ !saori falló: ${e.message}` });
    }
  },
};
