// Cliente de ManhwaWeb (https://manhwaweb.com) + generador de PDF.
// API pública de la web (misma que usa su frontend React):
//   búsqueda : GET /manhwa/library?buscar=X&page=N
//   detalle  : GET /manhwa/see/<id>            (lista de capítulos)
//   capítulo : GET /chapters/see_new/<slug>    (array de URLs de imágenes)
// Imágenes: webp en img1mw/img2mw.xyz (permiten hotlink).
// PDF: PyMuPDF vía lib/manga_pdf.py (robusto con webp/jpeg/png).
const { spawn } = require('child_process');
const path = require('path');

const API = 'https://api.manhwaweb.com';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Mobile Safari/537.36';

const PYTHON = process.env.PI_PYTHON || 'python3';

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

/** Busca manhwas/manhuas por texto. Normaliza al shape: { id, nombre, caps, tipo, imagen } */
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

/** Trae el detalle (capítulos) de un manga. Devuelve { nombre, sinopsis, caps: [numero,...], slugs: Map } */
async function detalle(id) {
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

/** Imágenes de un capítulo, dado su slug ("id-N_01") */
async function imagenesCap(slug) {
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

module.exports = { buscar, detalle, imagenesCap, generarPdf, MAX_IMAGENES_POR_PDF, API };
