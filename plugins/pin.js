const sharp = require('sharp');
const { pipeline } = require('node:stream/promises');
const { buffer } = require('node:stream/consumers');
const { prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const { Carousel } = require('@qadeer-xtech/rich');
const { consultar, esInapropiado } = require('../lib/stellarwa');
const { abrirHttp, limitarFlujo } = require('../lib/http-publico');
const U = require('../lib/utils');

const MAX_TARJETAS = 6;
const MAX_CANDIDATAS = 12;
const MAX_BYTES = 12 * 1024 * 1024;
const CDN = 'https://i.pinimg.com';

function urlHttps(valor) {
  if (typeof valor !== 'string') return null;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch { return null; }
}

function* imagenes(valor) {
  if (typeof valor === 'string') {
    const url = urlHttps(valor);
    if (url?.origin === CDN && /\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname)) yield url.href;
  } else if (valor && typeof valor === 'object') {
    for (const hijo of Object.values(valor)) yield* imagenes(hijo);
  }
}

function enlacePin(valor) {
  const url = urlHttps(valor);
  if (!url) return null;
  const id = /^\/pin\/(\d+)\/?$/.exec(url.pathname)?.[1];
  if (id && (url.hostname === 'pinterest.com' || url.hostname.endsWith('.pinterest.com'))) {
    return `https://www.pinterest.com/pin/${id}/`;
  }
  return url.hostname === 'pin.it' && /^\/[\w-]+\/?$/.test(url.pathname) ? `${url.origin}${url.pathname}` : null;
}

function* resultadosDe(valor) {
  if (typeof valor === 'string') {
    const pin = enlacePin(valor);
    if (pin) yield { pin, fotos: [] };
    else for (const foto of imagenes(valor)) yield { fotos: [foto] };
  } else if (valor && typeof valor === 'object') {
    const hijos = Object.values(valor);
    if (!Array.isArray(valor)) {
      const id = valor.pin_id ?? valor.pinId ?? valor.id;
      const idExacto = typeof id === 'string' || Number.isSafeInteger(id);
      const pin = hijos.map(enlacePin).find(Boolean)
        || (idExacto && /^\d{8,24}$/.test(id) ? `https://www.pinterest.com/pin/${id}/` : null);
      if (pin) {
        yield { pin, fotos: [...imagenes(valor)] };
        return;
      }
    }
    for (const hijo of hijos) yield* resultadosDe(hijo);
  }
}

const huellaFoto = url => new URL(url).pathname.replace(/^\/[^/]+\//, '/');

function candidatas(json) {
  const seleccion = [];
  const pines = new Set();
  const fotos = new Set();
  for (const resultado of resultadosDe(json?.data ?? json?.result ?? json)) {
    if ((resultado.pin && pines.has(resultado.pin)) || resultado.fotos.some(url => fotos.has(huellaFoto(url)))) continue;
    seleccion.push(resultado);
    if (resultado.pin) pines.add(resultado.pin);
    for (const foto of resultado.fotos) fotos.add(huellaFoto(foto));
    if (seleccion.length === MAX_CANDIDATAS) break;
  }
  return seleccion;
}

async function descargar(url) {
  const signal = AbortSignal.timeout(12_000);
  const { res } = await abrirHttp(url, { headers: { Accept: 'image/*' }, signal });
  if (res.statusCode !== 200 || Number(res.headers['content-length']) > MAX_BYTES) {
    res.destroy();
    return null;
  }
  const { flujo } = limitarFlujo(MAX_BYTES);
  return pipeline(res, flujo, buffer, { signal });
}

function ordenarFotos(fotos) {
  const tamano = (url) => {
    const [, variante] = new URL(url).pathname.split('/');
    return variante === 'originals' ? Infinity : parseInt(variante, 10) || 0;
  };
  const originales = fotos.map(url => url.replace(/^(https:\/\/i\.pinimg\.com)\/\d+x[^/]*\//, '$1/originals/'));
  return [...new Set([...fotos, ...originales])].sort((a, b) => tamano(b) - tamano(a));
}

function prepararJpeg(original) {
  if (!original?.length || original.length > MAX_BYTES) return null;
  return sharp(original, { limitInputPixels: 40_000_000 }).rotate()
    .resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 92 }).toBuffer().catch(() => null);
}

async function preparar(sock, { pin, fotos }) {
  const altaCalidad = pin
    ? await consultar('/dl/pinterest', { url: pin }, { timeoutMs: 15_000 }).catch(() => null)
    : null;
  let url = pin;
  let image = await prepararJpeg(altaCalidad?.buffer);
  if (!image) {
    const enlaces = [...imagenes(altaCalidad?.json?.data ?? altaCalidad?.json?.result ?? altaCalidad?.json)];
    for (const foto of ordenarFotos([...enlaces, ...fotos]).slice(0, 5)) {
      image = await prepararJpeg(await descargar(foto).catch(() => null));
      if (!image) continue;
      url = foto;
      break;
    }
  }
  if (!image) return null;
  const { imageMessage } = await prepareWAMessageMedia({ image }, { upload: sock.waUploadToServer, mediaUploadTimeoutMs: 15_000 });
  return { imageMessage, url };
}

module.exports = {
  name: 'pin',
  public: true,
  segundoPlano: true,
  run: async ({ sock, groupJid, args, reply }) => {
    const query = args.join(' ').trim();
    if (!query || query.length > 150) return reply({ text: U.aPrefijo('Uso: !pin <búsqueda> (hasta 150 caracteres).') });
    if (esInapropiado(query)) return;

    try {
      const { json } = await consultar('/search/pinterest', { query }, { method: 'POST' });
      const seleccion = candidatas(json);
      const resultados = [];
      for (let i = 0; i < seleccion.length && resultados.length < MAX_TARJETAS;) {
        const cantidad = Math.min(3, MAX_TARJETAS - resultados.length);
        const lote = await Promise.all(seleccion.slice(i, i + cantidad)
          .map(resultado => preparar(sock, resultado).catch(() => null)));
        resultados.push(...lote.filter(Boolean));
        i += cantidad;
      }
      if (!resultados.length) return reply({ text: '🔎 No encontré imágenes de Pinterest que pudiera mostrar.' });

      const tarjetas = resultados.map(({ imageMessage, url }, i) => ({
        header: { hasMediaAttachment: true, imageMessage },
        body: { text: `Imagen ${i + 1} de ${resultados.length}` },
        nativeFlowMessage: { buttons: [{
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({ display_text: 'Abrir imagen', url }),
        }] },
      }));
      await new Carousel(sock).setBody(`📌 Pinterest: *${query}*`).addCard(tarjetas).send(groupJid);
    } catch {
      return reply({ text: '❌ No pude mostrar los resultados de Pinterest. Inténtalo más tarde.' });
    }
  },
};
