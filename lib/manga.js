// Clientes de ManhwaWeb, InManga y YupManga (en español) + generador de PDF.
//
// MANHWAWEB (https://manhwaweb.com) — API pública de la web (su frontend React):
//   búsqueda : GET /manhwa/library?buscar=X&page=N
//   detalle  : GET /manhwa/see/<id>            (lista de capítulos)
//   capítulo : GET /chapters/see_new/<slug>    (array de URLs de imágenes)
//   Imágenes: webp en img1mw/img2mw.xyz (permiten hotlink).
//
// INMANGA (https://inmanga.com) — mismos endpoints que usa su frontend jQuery:
//   búsqueda : POST /manga/getMangasConsultResult  (HTML; requiere sesión/cookies)
//   capítulos: GET  /chapter/getall?mangaIdentification=<guid>  (JSON doble)
//   páginas  : GET  /chapter/chapterIndexControls?identification=<capGuid> (HTML;
//              el select #PageList trae los guids de página en orden)
//   imágenes : https://cdn1.intomanga.com/i/m/<mangaGuid>/c/<capGuid>/o/<pagGuid>.jpg
//   Ids internos con prefijo "im:" y slugs de capítulo "im_<capGuid>".
//
// YUPMANGA (https://www.yupmanga.com) — sólo búsqueda (JSON, mismo AJAX del sitio).
// Su lector usa un desafío JS anti-bot, así que estos resultados llevan enlace de
// lectura online en vez de PDF. Ids con prefijo "ym:".
//
// PDF: PyMuPDF vía lib/manga_pdf.py (robusto con webp/jpeg/png).
const { spawn } = require('child_process');
const path = require('path');

const API = 'https://api.manhwaweb.com';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Mobile Safari/537.36';

const INMANGA = 'https://inmanga.com';
const INMANGA_CDN = 'https://cdn1.intomanga.com';
const YUPMANGA = 'https://www.yupmanga.com';

const PYTHON = process.env.PI_PYTHON || 'python3';

const norma = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Cuánto coincide un título con la consulta: 0 exacta, 1 empieza, 2 contiene, 3 demás */
function coincidencia(nombre, query) {
  const n = norma(nombre), q = norma(query);
  if (!q) return 3;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.includes(q)) return 2;
  return 3;
}

async function postFormulario(url, cuerpo, cabecerasExtra = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', ...cabecerasExtra },
      body: cuerpo,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
    return await res.text();
  } finally { clearTimeout(t); }
}

async function getTexto(url, cabecerasExtra = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, ...cabecerasExtra }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
    return await res.text();
  } finally { clearTimeout(t); }
}

async function fetchJson(url, reintentos = 2) {
  let ultimoErr;
  for (let i = 0; i <= reintentos; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(url, {
        headers: { 'user-agent': UA, origin: 'https://manhwaweb.com', accept: 'application/json' },
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status} en ${url.replace(API, '')}`);
      return await res.json();
    } catch (e) {
      ultimoErr = e;
      if (i < reintentos) await new Promise(r => setTimeout(r, 900 * (i + 1)));
    }
  }
  throw ultimoErr;
}

/** Busca en ManhwaWeb. Normaliza al shape: { id, nombre, caps, tipo, imagen, ... } */
async function buscar(query, page = 0) {
  const url = `${API}/manhwa/library?buscar=${encodeURIComponent(query)}&estado=&tipo=&erotico=&demografia=&order_item=alfabetico&order_dir=desc&page=${page}&generes=`;
  const json = await fetchJson(url);
  const data = json.data || [];
  return data.map(m => ({
    id: m.real_id || m._id,
    nombre: m.the_real_name || m.name_esp || m.real_id || 'Sin nombre',
    caps: Number(m._numero_cap) || 0,
    tipo: m._tipo || 'manhwa',
    imagen: m._imagen || '',
    rating: m.notas || null,
    adulto: m._erotico === 'si',
  }));
}

// ══════════════ INMANGA ══════════════
let sesionInmanga = { cookie: null, ts: 0 };

async function cookieInmanga(forzar = false) {
  if (!forzar && sesionInmanga.cookie && Date.now() - sesionInmanga.ts < 30 * 60 * 1000) return sesionInmanga.cookie;
  const res = await fetch(`${INMANGA}/manga/consult`, { headers: { 'user-agent': UA }, redirect: 'follow' });
  const galletas = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  sesionInmanga = { cookie: galletas.map(c => c.split(';')[0]).join('; ') || null, ts: Date.now() };
  return sesionInmanga.cookie;
}

const NOM_INMANGA = 'InManga';

/** Parsea el fragmento HTML que devuelve getMangasConsultResult */
function parsearResultadoInmanga(html) {
  const out = [];
  for (const bloque of html.split('<a href="/ver/manga/').slice(1)) {
    try {
      const href = bloque.slice(0, bloque.indexOf('"'));
      const guid = href.split('/').pop();
      if (!/^[0-9a-f-]{32,45}$/i.test(guid)) continue;
      const nombre = (bloque.match(/icon-book-open[^>]*><\/em>\s*([^<]+)</) || [])[1];
      if (!nombre) continue;
      const caps = Number(((bloque.match(/label-info pull-right">([\d.,]+)</) || [])[1] || '').replace('.', '')) || 0;
      const estado = ((bloque.match(/label-\w+ pull-right">([^<]+)<\/span><\/h4>\s*<em[^>]*icon-tag/) || [])[1] || '').trim();
      const imagen = ((bloque.match(/data-src="([^"]+)"/) || [])[1] || '').replace(/^..\\/, '');
      out.push({ id: `im:${guid}`, nombre: nombre.trim(), caps, tipo: 'manga', estado, imagen, rating: null, adulto: false, fuente: NOM_INMANGA });
    } catch (_) { /* bloque malformado */ }
  }
  return out;
}

/** Busca en InManga (renueva sesión si el servidor deja de devolver resultados) */
async function buscarInmanga(query) {
  const intento = async cookie => {
    const cuerpo = new URLSearchParams();
    cuerpo.append('filter[queryString]', query);
    cuerpo.append('filter[skip]', '0');
    cuerpo.append('filter[take]', '15');
    cuerpo.append('filter[sortby]', '1');
    cuerpo.append('filter[generes][]', '-1');
    return postFormulario(`${INMANGA}/manga/getMangasConsultResult`, cuerpo, {
      'x-requested-with': 'XMLHttpRequest',
      referer: `${INMANGA}/manga/consult`,
      ...(cookie ? { cookie } : {}),
    });
  };
  let cookie = await cookieInmanga().catch(() => null);
  let html = await intento(cookie);
  if (!html.includes('manga-result')) {
    cookie = await cookieInmanga(true).catch(() => null);
    html = await intento(cookie);
  }
  return parsearResultadoInmanga(html);
}

/** Capítulos de un manga de InManga (guid). Marca: nombre viaja en la "credencial". */
async function capsInmanga(guid) {
  const crudo = await fetchJson(`${INMANGA}/chapter/getall?mangaIdentification=${encodeURIComponent(guid)}`);
  const interno = typeof crudo.data === 'string' ? JSON.parse(crudo.data) : crudo.data;
  const caps = (interno.result || [])
    .map(c => ({ numero: Number(c.Number) || 0, slug: `im_${c.Identification}` }))
    .sort((a, b) => b.numero - a.numero);
  return caps;
}

/** Imágenes de un capítulo de InManga a partir de su guid de capítulo */
async function imagenesCapInmanga(capGuid) {
  const html = await getTexto(`${INMANGA}/chapter/chapterIndexControls?identification=${encodeURIComponent(capGuid)}`, {
    'x-requested-with': 'XMLHttpRequest', referer: `${INMANGA}/`,
  });
  const oculto = nombre => ((html.match(new RegExp(`<input[^>]*id="${nombre}"[^>]*value="([^"]*)"`)) ||
                            html.match(new RegExp(`<input[^>]*value="([^"]*)"[^>]*id="${nombre}"`)) || [])[1] || '');
  const mangaGuid = oculto('MangaIdentification');
  const nombre = oculto('MangaName') || oculto('FriendlyMangaName') || 'Manga';
  const cap = oculto('ChapterNumber') || '';
  const selPaginas = html.match(/<select[^>]*id="PageList"[^>]*>([\s\S]*?)<\/select>/);
  let ids = [];
  if (selPaginas) {
    ids = [...selPaginas[1].matchAll(/<option[^>]*value="([0-9a-f-]{32,45})"[^>]*>/gi)].map(m => m[1]);
  } else {
    // contingencia: contenedores de imagen en cascada (id = guid de página)
    ids = [...html.matchAll(/<div[^>]*class="[^"]*ImageContainer[^"]*"[^>]*id="([0-9a-f-]{32,45})"/gi)].map(m => m[1]);
  }
  const paginas = ids.map(pid => `${INMANGA_CDN}/i/m/${mangaGuid}/c/${capGuid.toLowerCase()}/o/${pid}.jpg`);
  return { nombre, cap, imgs: paginas };
}

// ══════════════ YUPMANGA (sólo búsqueda) ══════════════
async function buscarYupmanga(query) {
  const txt = await getTexto(`${YUPMANGA}/ajax/search_series.php?q=${encodeURIComponent(query)}`, {
    'x-requested-with': 'XMLHttpRequest', accept: 'application/json', referer: `${YUPMANGA}/`,
  });
  let json;
  try { json = JSON.parse(txt); } catch (_) { return []; }
  return (json.series || []).slice(0, 10).map(s => ({
    id: `ym:${s.id}`,
    nombre: String(s.title || '').trim(),
    caps: 0,
    tipo: 'manga',
    descripcion: String(s.description || '').slice(0, 120),
    enlace: `${YUPMANGA}/series.php?id=${s.id}`,
    imagen: '', rating: null, adulto: false,
    fuente: 'YupManga',
  }));
}

/**
 * Busca en todas las fuentes en paralelo y junta los resultados.
 * Ordena: coincidencia exacta → empieza por → contiene → el resto; sin duplicados.
 */
async function buscarTodas(query) {
  const resultados = await Promise.allSettled([
    buscar(query).then(r => r.map(m => ({ ...m, fuente: 'ManhwaWeb', puntuacion: coincidencia(m.nombre, query) }))),
    buscarInmanga(query).then(r => r.map(m => ({ ...m, puntuacion: coincidencia(m.nombre, query) }))),
    buscarYupmanga(query).then(r => r.map(m => ({ ...m, puntuacion: coincidencia(m.nombre, query) }))),
  ]);
  const vistos = new Set();
  const unidos = [];
  for (const r of resultados) {
    if (r.status !== 'fulfilled') { console.error('[MANGA-FUENTE]', r.reason?.message); continue; }
    for (const m of r.value) {
      const clave = `${m.fuente}|${norma(m.nombre)}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      unidos.push(m);
    }
  }
  return unidos.sort((a, b) => a.puntuacion - b.puntuacion || b.caps - a.caps);
}

/** Detalle unificado según el prefijo del id ("mw:id", "im:guid:nombre", "ym:sid") */
async function detalle(id) {
  if (id.startsWith('im:')) {
    const [, guid, nombreCod] = id.split(':');
    const caps = await capsInmanga(guid);
    return { id, nombre: nombreCod ? decodeURIComponent(nombreCod) : 'Manga', caps, fuente: 'InManga' };
  }
  if (id.startsWith('ym:')) {
    const [, sid, nombreCod] = id.split(':');
    return { id, nombre: nombreCod ? decodeURIComponent(nombreCod) : 'Manga', caps: [], fuente: 'YupManga', enlace: `${YUPMANGA}/series.php?id=${sid}` };
  }
  const d = await detalleManhwaweb(id);
  return { ...d, id, fuente: 'ManhwaWeb' };
}

/** Trae el detalle (capítulos) de un manga de ManhwaWeb. */
async function detalleManhwaweb(id) {
  const d = await fetchJson(`${API}/manhwa/see/${id}`);
  let capsRaw = [];
  try {
    if (Array.isArray(d.chapters) && d.chapters.length) capsRaw = d.chapters;
    else if (typeof d._chapters === 'string' && d._chapters !== '[]') capsRaw = JSON.parse(d._chapters);
    else if (Array.isArray(d._chapters)) capsRaw = d._chapters;
  } catch (_) { capsRaw = []; }
  const caps = (capsRaw || [])
    .map(c => ({
      numero: c.chapter,
      slug: (c.link || '').split('/leer/')[1] || `${id}-${c.chapter}_01`,
    }))
    .sort((a, b) => b.numero - a.numero); // más reciente primero
  let sinopsis = d._sinopsis || '';
  try { if (sinopsis.startsWith('{') || sinopsis.startsWith('[')) sinopsis = JSON.parse(sinopsis)?.es ?? sinopsis; } catch (_) {}
  return {
    id,
    nombre: d.the_real_name || d.name_esp || id,
    imagen: d._imagen || '',
    sinopsis: String(sinopsis).slice(0, 400),
    caps,
  };
}

/** Imágenes de un capítulo, dado su slug (ManhwaWeb "id-N_01" o InManga "im_<capGuid>") */
async function imagenesCap(slug) {
  const m = String(slug).match(/^im_([0-9a-f-]{32,45})$/i);
  if (m) return imagenesCapInmanga(m[1]);
  const d = await fetchJson(`${API}/chapters/see_new/${encodeURIComponent(slug)}`);
  const imgs = Array.isArray(d.img) ? d.img : [];
  return { nombre: d.name || '', cap: d.chapter, imgs };
}

// ======================= PDF =======================
// manga_pdf.py baja las imágenes, corta las tiras largas en páginas legibles y compone el PDF.
const SCRIPT_PDF = path.join(__dirname, 'manga_pdf.py');

/** Devuelve { pages, errores }. Con pages 0 no se pudo cargar ninguna imagen y no hay PDF. */
function generarPdf(imagenes, salida, titulo) {
  return new Promise((resolve, reject) => {
    const p = spawn(PYTHON, [SCRIPT_PDF, salida, titulo || 'Manga'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.stdin.on('error', () => {});
    p.on('error', reject);
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`pdf exit=${code}: ${(err || out).trim().slice(-180)}`));
      try { resolve(JSON.parse(out)); } catch (e) { reject(e); }
    });
    p.stdin.end(JSON.stringify(imagenes));
  });
}

// Límite de imágenes por PDF, para no reventar WhatsApp
const MAX_IMAGENES_POR_PDF = 220;

module.exports = { buscar, buscarTodas, detalle, imagenesCap, generarPdf, MAX_IMAGENES_POR_PDF, API };
