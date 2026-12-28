// Cliente de ManhwaWeb (https://manhwaweb.com) + generador de PDF.
// API pública de la web (misma que usa su frontend React):
//   búsqueda : GET /manhwa/library?buscar=X&page=N
//   detalle  : GET /manhwa/see/<id>            (lista de capítulos)
//   capítulo : GET /chapters/see_new/<slug>    (array de URLs de imágenes)
// Imágenes: webp en img1mw/img2mw.xyz (permiten hotlink).
// PDF: PyMuPDF vía script helper de Python (robusto con webp/jpeg/png).
const { spawn } = require('child_process');
const path = require('path');
const U = require('./utils');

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
// Script python: baja las imágenes con urllib y compone el PDF con PyMuPDF.
// Args: [archivoListaJson] [salidaPdf] [titulo]
// El JSON de entrada: [{url, cachePath opcional}]
const HELPER = `
import json, sys, os, io
import urllib.request
import pymupdf
from PIL import Image

lista_path, salida, titulo = sys.argv[1], sys.argv[2], sys.argv[3]
items = json.load(open(lista_path))
doc = pymupdf.open()
errores = 0
HDRS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64)", "Referer": "https://manhwaweb.com/"}
for it in items:
    data = b""
    if it.get("cachePath") and os.path.exists(it["cachePath"]):
        data = open(it["cachePath"], "rb").read()
    else:
        req = urllib.request.Request(it["url"], headers=HDRS)
        for inten in range(2):
            try:
                data = urllib.request.urlopen(req, timeout=25).read()
                break
            except Exception:
                if inten == 1: data = b""
    if not data:
        errores += 1
        continue
    try:
        pil = Image.open(io.BytesIO(data)).convert("RGB")
        pil.thumbnail((850, 3600))
        buf = io.BytesIO()
        pil.save(buf, "JPEG", quality=62, optimize=True)
        w_mm, h_mm = 120.0, 120.0 * pil.height / max(pil.width, 1)
        rect = pymupdf.Rect(0, 0, w_mm, h_mm)
        page = doc.new_page(width=w_mm, height=h_mm)
        page.insert_image(rect, stream=buf.getvalue())  # JPEG directo: PDF liviano
    except Exception:
        errores += 1
if titulo:
    try:
        doc.set_metadata({"title": titulo, "producer": "Ashley Bot"})
        doc[0].insert_text((4, 8), titulo[:60], fontsize=7, color=(0.1, 0.1, 0.1))
    except Exception:
        pass
n_pages = doc.page_count
doc.save(salida, deflate=True)
doc.close()
print(json.dumps({"pages": n_pages, "errores": errores}))
`;


async function generarPdf(imagenes, salida, titulo, cacheDir) {
  const items = imagenes.map(u => ({ url: u }));
  if (cacheDir) { try { require('fs').mkdirSync(cacheDir, { recursive: true }); } catch (_) {} }
  const lista = tempJson(items);
  const script = tempPy();
  return new Promise((resolve, reject) => {
    const p = spawn(PYTHON, [script, lista, salida, titulo || 'Manga'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', code => {
      if (code === 0 && require('fs').existsSync(salida)) resolve(JSON.parse(out || '{}'));
      else reject(new Error(`pdf exit=${code}: ${(err || out).slice(0, 180)}`));
    });
  });
}

function tempJson(obj) {
  const fs = require('fs');
  const p = path.join(U.TMP_DIR, `mangalist_${require('crypto').randomBytes(5).toString('hex')}.json`);
  fs.writeFileSync(p, JSON.stringify(obj));
  return p;
}
function tempPy() {
  const fs = require('fs');
  const crypto = require('crypto');
  const p = path.join(U.TMP_DIR, `mkpdf_${crypto.randomBytes(4).toString('hex')}.py`);
  fs.writeFileSync(p, HELPER);
  return p;
}

// límite de páginas por PDF para no reventar WhatsApp (~50 MB). Ancho máximo razonable:
const MAX_IMAGENES_POR_PDF = 220;

module.exports = { buscar, detalle, imagenesCap, generarPdf, MAX_IMAGENES_POR_PDF, API };
