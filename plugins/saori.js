const path = require('path');
const sharp = require('sharp');
const { aSticker } = require('../lib/sticker');

const IMAGEN = path.join(__dirname, '..', 'data', 'saori.png');
const LIENZO = 900;
const PERSONAJE = 340;
const PERSONAJE_X = LIENZO - PERSONAJE;
const PERSONAJE_Y = LIENZO - PERSONAJE;
// Punto de la cabeza dentro del lienzo: la cola del globo apunta aquí
const CABEZA = { x: PERSONAJE_X + 155, y: PERSONAJE_Y + 4 };
const MAX_CARACTERES = 17;
const MAX_LINEAS = 6;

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

// Globo a la izquierda de la chica; la cola sale de su parte inferior derecha y apunta a su cabeza
function globo(texto) {
  const lineas = envolver(texto);
  const fuente = 40;
  const interlinea = 54;
  const margen = 24;
  const x = 30;
  const w = 470;
  const h = lineas.length * interlinea + margen * 2;
  const y = Math.max(20, CABEZA.y - 70 - h);
  const textos = lineas.map((linea, i) =>
    `<text x="${x + margen}" y="${y + margen + fuente + i * interlinea}" font-family="sans-serif" font-size="${fuente}" font-weight="bold" fill="black">${escapar(linea)}</text>`
  ).join('');
  const baseY = y + h - 4;
  const cola = `<polygon points="${x + w - 160},${baseY} ${CABEZA.x},${CABEZA.y} ${x + w - 50},${baseY}" fill="white" stroke="black" stroke-width="6" stroke-linejoin="round"/>`;
  return `<svg width="${LIENZO}" height="${LIENZO}" xmlns="http://www.w3.org/2000/svg">
    ${cola}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="40" fill="white" stroke="black" stroke-width="6"/>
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
      const personaje = await sharp(IMAGEN).resize(PERSONAJE, PERSONAJE, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } }).png().toBuffer();
      const png = await sharp({ create: { width: LIENZO, height: LIENZO, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
        .composite([
          { input: Buffer.from(globo(texto)), top: 0, left: 0 },
          { input: personaje, top: PERSONAJE_Y, left: PERSONAJE_X },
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
