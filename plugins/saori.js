const path = require('path');
const sharp = require('sharp');
const { aSticker } = require('../lib/sticker');

const IMAGEN = path.join(__dirname, '..', 'data', 'saori.png');
const MAX_CARACTERES = 15;
const MAX_LINEAS = 4;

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

// Globo de diálogo sobre la parte superior derecha de la imagen
function globo(ancho, alto, texto) {
  const lineas = envolver(texto);
  const fuente = 34;
  const interlinea = 46;
  const margen = 20;
  const x = 510;
  const y = 20;
  const w = 370;
  const h = lineas.length * interlinea + margen * 2;
  const textos = lineas.map((linea, i) =>
    `<text x="${x + margen}" y="${y + margen + fuente + i * interlinea}" font-family="sans-serif" font-size="${fuente}" font-weight="bold" fill="black">${escapar(linea)}</text>`
  ).join('');
  return `<svg width="${ancho}" height="${alto}" xmlns="http://www.w3.org/2000/svg">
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
      const { width, height } = await sharp(IMAGEN).metadata();
      const png = await sharp(IMAGEN)
        .composite([{ input: Buffer.from(globo(width, height, texto)) }])
        .png()
        .toBuffer();
      return reply({ sticker: await aSticker(png) });
    } catch (e) {
      console.error('[SAORI]', e.message);
      await reply({ text: `❌ !saori falló: ${e.message}` });
    }
  },
};
