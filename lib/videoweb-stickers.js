const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { consultar, esInapropiado } = require('./stellarwa');
const { abrirHttp } = require('./http-publico');
const Telegram = require('./telegram-sticker');
const { lottieAWebp } = require('./lottie');
const V = require('./videoweb');

// Stickers para el editor de video, con los mismos buscadores y filtros que !buscarsticker (StickerLy) y !tsearch (Telegram).
// La página nunca ve ni manda direcciones: pide "el sticker 3 de este pack" y el bot lo busca en lo que ya consultó.
const TTL = 60 * 60 * 1000, MAX_PACKS = 60, MAX_MINIS = 600, MAX_BYTES = 5 * 1024 * 1024;
const FORMATOS = ['webp', 'png', 'gif', 'jpeg'];
const packs = new Map(), minis = new Map(), cola = V.crearCola(4);
const { ErrorVideo } = V;
const PROHIBIDO = 'Eso no se puede buscar aquí.';
const texto = (x, n) => String(x ?? '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, n);

async function descargar(url) {
  const { res } = await abrirHttp(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
  if (res.statusCode !== 200) { res.destroy(); throw new Error(`HTTP ${res.statusCode}`); }
  const trozos = [];
  let bytes = 0;
  for await (const t of res) { bytes += t.length; if (bytes > MAX_BYTES) { res.destroy(); throw new Error('sticker demasiado grande'); } trozos.push(t); }
  return Buffer.concat(trozos);
}

const FUENTES = {
  ly: {
    codigo: /^[A-Za-z0-9]{4,12}$/, enlace: /^https:\/\/sticker\.ly\/s\/([A-Za-z0-9]{4,12})\/?$/i,
    async buscar(q) {
      if (esInapropiado(q)) throw new ErrorVideo(PROHIBIDO);
      return (await require('../plugins/buscarsticker').buscar(q)).map(p => ({ codigo: String(p.url || '').split('/').pop(), nombre: p.name, n: p.stickerCount, animado: !!p.isAnimated, autor: p.author }));
    },
    async pack(codigo) {
      const d = (await consultar('/stickerly/detail', { url: `https://sticker.ly/s/${codigo}` })).json.detalles || {};
      if (esInapropiado(d.name, d.author?.name, d.author?.username)) throw new ErrorVideo('Ese pack no está permitido.');
      return { nombre: d.name, stickers: (d.stickers || []).filter(s => s?.imageUrl).map(s => ({ url: s.imageUrl, animado: !!s.isAnimated })) };
    },
    bajar: s => descargar(s.url),
    mini: s => descargar(s.url),
  },
  tg: {
    codigo: /^[a-z0-9_]{1,64}$/i, enlace: /^https:\/\/t\.me\/addstickers\/([a-z0-9_]{1,64})\/?$/i,
    // Siempre con el filtro del público: el video puede acabar en un grupo
    async buscar(q) {
      const T = require('../plugins/tsearch');
      if (T.bloqueado(false, q)) throw new ErrorVideo(PROHIBIDO);
      return (await T.buscar(q)).filter(p => !T.packBloqueado(p, p.codigo, false)).map(p => ({ codigo: p.codigo, nombre: p.title?.trim() || p.name, n: p.stickerCount, animado: ['animated', 'video'].includes(p.type), autor: 'Telegram' }));
    },
    async pack(codigo) {
      const T = require('../plugins/tsearch');
      if (T.bloqueado(false, codigo)) throw new ErrorVideo('Ese pack no está permitido.');
      const { pack, links } = (await consultar('/telegram/detail', { url: `https://t.me/addstickers/${codigo}` })).json?.result || {};
      if (!pack || !Array.isArray(links)) throw new Error('respuesta de pack inválida');
      if (T.packBloqueado(pack, codigo, false)) throw new ErrorVideo('Ese pack no está permitido.');
      return { nombre: pack.title?.trim() || pack.name, stickers: links.filter(s => s?.url && (!s.status || s.status === 200)).map(s => ({ url: s.url, animado: ['animated', 'video'].includes(pack.type) })) };
    },
    bajar: async s => {
      const senal = AbortSignal.timeout(90000);
      try { return (await Telegram.prepararSticker(s, senal, tgs => lottieAWebp(tgs, { signal: senal }), 512)).buffer; } catch (e) {
        if (senal.aborted) throw e;
        return (await Telegram.prepararSticker(s, senal)).buffer; // demasiado complejo: la versión ligera
      }
    },
    mini: s => Telegram.primerCuadro(s, AbortSignal.timeout(30000)),
  },
};
function fuente(donde) {
  if (!Object.hasOwn(FUENTES, donde)) throw new ErrorVideo('Elige StickerLy o Telegram.');
  return FUENTES[donde];
}
const falla = (que, aviso) => e => {
  if (e instanceof ErrorVideo) throw e;
  console.error('[VIDEOEDITOR] stickers', que, e.message);
  throw new ErrorVideo(aviso);
};

async function buscar(donde, consulta) {
  const f = fuente(donde), q = texto(consulta, 80), directo = q.match(f.enlace)?.[1];
  if (!q) throw new ErrorVideo('Escribe qué sticker buscas.');
  if (directo) { const p = await abrir(donde, directo); return [{ codigo: directo, nombre: p.nombre, n: p.stickers.length, animado: p.stickers.some(s => s.animado), autor: '' }]; }
  const l = await f.buscar(q).catch(falla('buscar', 'No se pudo buscar ahora. Prueba otra vez.'));
  return l.filter(p => f.codigo.test(p.codigo)).slice(0, 60).map(p => ({ codigo: p.codigo, nombre: texto(p.nombre, 60) || 'Pack sin nombre', n: Number(p.n) || 0, animado: p.animado, autor: texto(p.autor, 40) }));
}

// Se guarda la promesa: dos personas que abren el mismo pack hacen una sola consulta
const enCache = (donde, codigo) => { const g = packs.get(`${donde}:${codigo}`); return g && Date.now() - g.ts < TTL ? g.p : null; };
function abrir(donde, codigo) {
  const f = fuente(donde);
  if (typeof codigo !== 'string' || !f.codigo.test(codigo)) throw new ErrorVideo('Ese pack no existe.');
  const listo = enCache(donde, codigo), k = `${donde}:${codigo}`;
  if (listo) return listo;
  const p = f.pack(codigo).then(r => {
    if (!r.stickers.length) throw new ErrorVideo('Ese pack no tiene stickers que se puedan usar.');
    return { nombre: texto(r.nombre, 60) || 'Pack', stickers: r.stickers.slice(0, 200) };
  }).catch(e => { packs.delete(k); return falla('abrir', 'No se pudo abrir ese pack. Prueba con otro.')(e); });
  packs.delete(k);
  packs.set(k, { ts: Date.now(), p });
  if (packs.size > MAX_PACKS) packs.delete(packs.keys().next().value);
  return p;
}
async function uno(donde, codigo, n) {
  const p = await abrir(donde, codigo), s = Number.isInteger(n) && p.stickers[n];
  if (!s) throw new ErrorVideo('Ese sticker ya no está.');
  return { s, nombre: p.nombre };
}

// Miniatura quieta. Solo de packs ya abiertos, así la página no puede gastar consultas pidiendo imágenes.
async function mini(donde, codigo, n) {
  const p = Object.hasOwn(FUENTES, donde) && enCache(donde, codigo), s = (await p)?.stickers[n];
  if (!s) return null;
  if (minis.has(s.url)) return minis.get(s.url);
  const b = cola.poner(s, async () => {
    const cruda = await FUENTES[donde].mini(s), { format, pages = 1 } = await sharp(cruda, { limitInputPixels: 4096 * 4096 }).metadata();
    if (!FORMATOS.includes(format)) throw new Error('formato de sticker no compatible');
    return sharp(cruda, { page: Math.floor(pages / 3), limitInputPixels: 4096 * 4096 }).resize(160, 160, { fit: 'inside' }).webp({ quality: 75 }).toBuffer();
  }).catch(e => { minis.delete(s.url); console.warn('[VIDEOEDITOR] miniatura', e.message); return null; });
  minis.set(s.url, b);
  if (minis.size > MAX_MINIS) minis.delete(minis.keys().next().value);
  return b;
}

async function poner(m, donde, codigo, n) {
  V.hayLugar(m, MAX_BYTES);
  const { s, nombre } = await uno(donde, codigo, n);
  const b = await cola.poner(m, async () => {
    const c = await FUENTES[donde].bajar(s);
    if (!FORMATOS.includes((await sharp(c, { limitInputPixels: 4096 * 4096 }).metadata()).format)) throw new Error('formato de sticker no compatible');
    return c;
  }).catch(falla('bajar', 'No se pudo traer ese sticker. Prueba con otro.'));
  const f = path.join(m.carpeta, `subida-${V.id()}`);
  fs.writeFileSync(f, b);
  return V.agregar(m, f, nombre);
}

module.exports = { buscar, abrir, mini, poner };
