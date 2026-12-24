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
const MAX_BYTES = 6 * 1024 * 1024;

function* imagenes(valor) {
  if (typeof valor === 'string') {
    let url;
    try { url = new URL(valor); } catch { return; }
    if (url.origin === 'https://i.pinimg.com' && !url.username && !url.password
      && /\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname)) yield url;
  } else if (valor && typeof valor === 'object') {
    for (const hijo of Object.values(valor)) yield* imagenes(hijo);
  }
}

function candidatas(json) {
  const urls = new Map();
  for (const url of imagenes(json?.data ?? json?.result ?? json)) {
    // El CDN cambia el primer segmento para cada tamaño de la misma imagen.
    const id = url.pathname.replace(/^\/[^/]+\//, '/');
    if (!urls.has(id)) urls.set(id, url.href);
    if (urls.size === MAX_CANDIDATAS) break;
  }
  return [...urls.values()];
}

async function preparar(sock, url) {
  const signal = AbortSignal.timeout(12_000);
  const { res } = await abrirHttp(url, { headers: { Accept: 'image/*' }, signal });
  if (res.statusCode !== 200 || Number(res.headers['content-length']) > MAX_BYTES) {
    res.destroy();
    return null;
  }
  const { flujo } = limitarFlujo(MAX_BYTES);
  const original = await pipeline(res, flujo, buffer, { signal });
  const image = await sharp(original, { limitInputPixels: 24_000_000 }).rotate()
    .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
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
      const urls = candidatas(json);
      const resultados = [];
      for (let i = 0; i < urls.length && resultados.length < MAX_TARJETAS;) {
        const cantidad = Math.min(3, MAX_TARJETAS - resultados.length);
        const lote = await Promise.all(urls.slice(i, i + cantidad)
          .map(url => preparar(sock, url).catch(() => null)));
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
