const path = require('path');
const sharp = require('sharp');
const { aSticker } = require('../lib/sticker');

// Plantilla completa: globo y personaje ya dibujados; el texto va dentro del globo
const PLANTILLA = path.join(__dirname, '..', 'data', 'saoriglobo.png');
// Área blanca interior del globo, en proporción al tamaño de la plantilla
const INTERIOR = { x: 0.07, y: 0.07, w: 0.42, h: 0.84 };
const PADDING = 24;
const MAX_LINEAS = 12;
const ANCHO_LETRA = 0.62;
const PESO_EMOJI = 1.9;
const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu;
const TWEMOJI = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/72x72';

// Imágenes de emoji a color (Twemoji), descargadas una vez y guardadas en memoria
const cacheEmoji = new Map();

function escapar(texto) {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Separa el texto en trozos de texto y de emoji
function tokenizar(texto) {
  const tokens = [];
  let ultimo = 0;
  for (const m of texto.matchAll(EMOJI)) {
    if (m.index > ultimo) tokens.push({ tipo: 'texto', valor: texto.slice(ultimo, m.index) });
    tokens.push({ tipo: 'emoji', valor: m[0] });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) tokens.push({ tipo: 'texto', valor: texto.slice(ultimo) });
  return tokens;
}

// Ancho aproximado en "caracteres" (un emoji ocupa casi dos letras)
function peso(texto) {
  return tokenizar(texto).reduce((total, t) => total + (t.tipo === 'emoji' ? PESO_EMOJI : [...t.valor].length), 0);
}

// Parte el texto en líneas de hasta maxCaracteres; si no caben en maxLineas, termina la última con "…"
function envolver(texto, maxCaracteres, maxLineas) {
  const lineas = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/)) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (peso(candidata) <= maxCaracteres) {
      actual = candidata;
    } else {
      if (actual) lineas.push(actual);
      actual = [...palabra].slice(0, maxCaracteres).join('');
    }
  }
  if (actual) lineas.push(actual);
  if (lineas.length > maxLineas) {
    lineas.length = maxLineas;
    const ultima = [...lineas[maxLineas - 1]].slice(0, maxCaracteres - 1).join('');
    lineas[maxLineas - 1] = ultima + '…';
  }
  return lineas;
}

// Busca el tamaño de letra más grande que quepa en el globo (ancho y alto disponibles)
function ajustarTexto(texto, anchoDisponible, altoDisponible) {
  for (let fuente = 110; fuente >= 24; fuente -= 2) {
    const interlinea = Math.round(fuente * 1.2);
    const lineas = envolver(texto, anchoDisponible / (fuente * ANCHO_LETRA), Infinity);
    const alto = (lineas.length - 1) * interlinea + fuente;
    if (lineas.length <= MAX_LINEAS && alto <= altoDisponible) return { fuente, interlinea, lineas };
  }
  const fuente = 24;
  const interlinea = Math.round(fuente * 1.2);
  return { fuente, interlinea, lineas: envolver(texto, anchoDisponible / (fuente * ANCHO_LETRA), MAX_LINEAS) };
}

// PNG de Twemoji para un emoji (null si no se puede descargar)
async function imagenEmoji(emoji) {
  const codigo = [...emoji].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');
  if (cacheEmoji.has(codigo)) return cacheEmoji.get(codigo);
  let imagen = null;
  try {
    const res = await fetch(`${TWEMOJI}/${codigo}.png`, { signal: AbortSignal.timeout(10000) });
    if (res.ok) imagen = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    console.warn('[SAORI] no pude descargar el emoji', codigo, e.message);
  }
  cacheEmoji.set(codigo, imagen);
  return imagen;
}

// Compone el texto dentro del globo: letras como SVG y emojis como imágenes a color
async function componerTexto(texto, ancho, alto) {
  const x0 = Math.round(ancho * INTERIOR.x);
  const y0 = Math.round(alto * INTERIOR.y);
  const w = Math.round(ancho * INTERIOR.w);
  const h = Math.round(alto * INTERIOR.h);
  const { fuente, interlinea, lineas } = ajustarTexto(texto, w - PADDING * 2, h - PADDING * 2);
  const altoTexto = (lineas.length - 1) * interlinea + fuente;
  const inicioY = y0 + PADDING + Math.max(0, (h - PADDING * 2 - altoTexto) / 2) + fuente;
  const tamanoEmoji = Math.round(fuente * 1.1);

  const emojis = new Set(lineas.flatMap(l => tokenizar(l).filter(t => t.tipo === 'emoji').map(t => t.valor)));
  const imagenes = new Map();
  await Promise.all([...emojis].map(async e => imagenes.set(e, await imagenEmoji(e))));

  const textos = [];
  const capas = [];
  for (const [i, linea] of lineas.entries()) {
    const baseline = Math.round(inicioY + i * interlinea);
    const tokens = tokenizar(linea);
    const anchoLinea = tokens.reduce((total, t) => total + (t.tipo === 'emoji' ? tamanoEmoji : [...t.valor].length * fuente * ANCHO_LETRA), 0);
    let x = x0 + w / 2 - anchoLinea / 2;
    for (const t of tokens) {
      if (t.tipo === 'texto') {
        textos.push(`<text x="${Math.round(x)}" y="${baseline}" font-family="sans-serif" font-size="${fuente}" font-weight="bold" fill="black">${escapar(t.valor)}</text>`);
        x += [...t.valor].length * fuente * ANCHO_LETRA;
      } else if (imagenes.get(t.valor)) {
        const png = await sharp(imagenes.get(t.valor)).resize(tamanoEmoji, tamanoEmoji).png().toBuffer();
        capas.push({ input: png, left: Math.round(x), top: Math.round(baseline - tamanoEmoji * 0.85) });
        x += tamanoEmoji;
      } else {
        textos.push(`<text x="${Math.round(x)}" y="${baseline}" font-family="Noto Color Emoji, sans-serif" font-size="${fuente}" fill="black">${escapar(t.valor)}</text>`);
        x += tamanoEmoji;
      }
    }
  }
  const svg = Buffer.from(`<svg width="${ancho}" height="${alto}" xmlns="http://www.w3.org/2000/svg">${textos.join('')}</svg>`);
  return [{ input: svg, top: 0, left: 0 }, ...capas];
}

module.exports = {
  name: 'saori',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!saori <texto>*' });

    try {
      const { width, height } = await sharp(PLANTILLA).metadata();
      const capas = await componerTexto(texto, width, height);
      const png = await sharp(PLANTILLA).composite(capas).png().toBuffer();
      return reply({ sticker: await aSticker(png) });
    } catch (e) {
      console.error('[SAORI]', e.message);
      await reply({ text: `❌ !saori falló: ${e.message}` });
    }
  },
};
