const sharp = require('sharp');
const { pipeline } = require('node:stream/promises');
const { buffer } = require('node:stream/consumers');
const { consultar } = require('./stellarwa');
const { abrirHttp, limitarFlujo } = require('./http-publico');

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
    // Las carpetas "140x140_RS" son fotos de perfil de quien subió el pin
    if (url?.origin === CDN && !/^\/[^/]+_RS\//.test(url.pathname) && /\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname)) yield url.href;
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

// Igual para todos los tamaños de una foto: la grande puede ser .png y su miniatura .jpg
const huellaFoto = url => new URL(url).pathname.replace(/^\/[^/]+\//, '/').replace(/\.\w+$/, '');

function candidatas(json, max) {
  const seleccion = [];
  const pines = new Set();
  const fotos = new Map(); // huella -> resultado que la tiene
  for (const resultado of resultadosDe(json?.data ?? json?.result ?? json)) {
    const igual = resultado.fotos.map(url => fotos.get(huellaFoto(url))).find(Boolean);
    if (igual) { // otro tamaño de una que ya está: sirve de repuesto si la grande no baja
      igual.fotos.push(...resultado.fotos.filter(url => !igual.fotos.includes(url) && fotos.get(huellaFoto(url)) === igual));
      continue;
    }
    if (resultado.pin && pines.has(resultado.pin)) continue;
    if (seleccion.length === max) break;
    seleccion.push(resultado);
    if (resultado.pin) pines.add(resultado.pin);
    for (const foto of resultado.fotos) fotos.set(huellaFoto(foto), resultado);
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

async function preparar({ pin, fotos }) {
  const altaCalidad = pin
    ? await consultar('/dl/pinterest', { url: pin }, { timeoutMs: 15_000 }).catch(() => null)
    : null;
  const original = await prepararJpeg(altaCalidad?.buffer);
  if (original) return original;
  const enlaces = [...imagenes(altaCalidad?.json?.data ?? altaCalidad?.json?.result ?? altaCalidad?.json)];
  for (const foto of ordenarFotos([...enlaces, ...fotos]).slice(0, 5)) {
    const image = await prepararJpeg(await descargar(foto).catch(() => null));
    if (image) return image;
  }
  return null;
}

// Resultados de una búsqueda: { pin, fotos }. preparar(resultado) → JPEG grande, o null.
async function buscar(query, max = MAX_CANDIDATAS) {
  const { json } = await consultar('/search/pinterest', { query }, { method: 'POST' });
  return candidatas(json, max);
}

// Lo que identifica a un resultado aunque cambie el tamaño de la foto
const clavesDe = ({ pin, fotos }) => [...new Set([...(pin ? [pin] : []), ...fotos.map(huellaFoto)])];

// Foto cuadrada de perfil: basta la primera que se pueda bajar, sin pedir la de más calidad
async function cuadrada(resultado, lado = 640) {
  const recortar = img => sharp(img, { limitInputPixels: 40_000_000 }).rotate().resize(lado, lado, { fit: 'cover', position: 'attention' }).jpeg({ quality: 88 }).toBuffer().catch(() => null);
  for (const url of resultado.fotos.slice(0, 3)) {
    const original = await descargar(url).catch(() => null), foto = original?.length ? await recortar(original) : null;
    if (foto) return foto;
  }
  const grande = await preparar(resultado);
  return grande && recortar(grande);
}

module.exports = { buscar, preparar, cuadrada, clavesDe };
