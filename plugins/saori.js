const path = require('path');
const sharp = require('sharp');
const { aSticker } = require('../lib/sticker');

// Plantilla completa: globo y personaje ya dibujados; el texto va dentro del globo
const PLANTILLA = path.join(__dirname, '..', 'data', 'saoriglobo.png');
// Área blanca interior del globo, en proporción al tamaño de la plantilla
const INTERIOR = { x: 0.07, y: 0.07, w: 0.42, h: 0.84 };
const PADDING = 24;
const MAX_LINEAS = 12;

function escapar(texto) {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Parte el texto en líneas de hasta maxCaracteres; si no caben en maxLineas, termina la última con "…"
function envolver(texto, maxCaracteres, maxLineas) {
  const lineas = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/)) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (candidata.length <= maxCaracteres) {
      actual = candidata;
    } else {
      if (actual) lineas.push(actual);
      actual = palabra.slice(0, maxCaracteres);
    }
  }
  if (actual) lineas.push(actual);
  if (lineas.length > maxLineas) {
    lineas.length = maxLineas;
    lineas[maxLineas - 1] = lineas[maxLineas - 1].slice(0, maxCaracteres - 1) + '…';
  }
  return lineas;
}

// Busca el tamaño de letra más grande que quepa en el globo (ancho y alto disponibles)
function ajustarTexto(texto, anchoDisponible, altoDisponible) {
  for (let fuente = 110; fuente >= 24; fuente -= 2) {
    const interlinea = Math.round(fuente * 1.2);
    const lineas = envolver(texto, Math.floor(anchoDisponible / (fuente * 0.6)), Infinity);
    const alto = (lineas.length - 1) * interlinea + fuente;
    if (lineas.length <= MAX_LINEAS && alto <= altoDisponible) return { fuente, interlinea, lineas };
  }
  const fuente = 24;
  const interlinea = Math.round(fuente * 1.2);
  return { fuente, interlinea, lineas: envolver(texto, Math.floor(anchoDisponible / (fuente * 0.6)), MAX_LINEAS) };
}

// SVG con el texto centrado en vertical dentro del globo
function textoEnGlobo(texto, ancho, alto) {
  const x0 = Math.round(ancho * INTERIOR.x);
  const y0 = Math.round(alto * INTERIOR.y);
  const w = Math.round(ancho * INTERIOR.w);
  const h = Math.round(alto * INTERIOR.h);
  const { fuente, interlinea, lineas } = ajustarTexto(texto, w - PADDING * 2, h - PADDING * 2);
  const altoTexto = (lineas.length - 1) * interlinea + fuente;
  const inicioY = y0 + PADDING + Math.max(0, (h - PADDING * 2 - altoTexto) / 2) + fuente;
  const textos = lineas.map((linea, i) =>
    `<text x="${x0 + w / 2}" y="${Math.round(inicioY + i * interlinea)}" text-anchor="middle" font-family="sans-serif" font-size="${fuente}" font-weight="bold" fill="black">${escapar(linea)}</text>`
  ).join('');
  return `<svg width="${ancho}" height="${alto}" xmlns="http://www.w3.org/2000/svg">${textos}</svg>`;
}

module.exports = {
  name: 'saori',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!saori <texto>*' });

    try {
      const { width, height } = await sharp(PLANTILLA).metadata();
      const png = await sharp(PLANTILLA)
        .composite([{ input: Buffer.from(textoEnGlobo(texto, width, height)), top: 0, left: 0 }])
        .png()
        .toBuffer();
      return reply({ sticker: await aSticker(png) });
    } catch (e) {
      console.error('[SAORI]', e.message);
      await reply({ text: `❌ !saori falló: ${e.message}` });
    }
  },
};
