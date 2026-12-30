// Cliente de Suwayomi-Server: ejecuta en el VPS las extensiones oficiales de
// Mihon/Tachiyomi (repo keiyoushi) y expone búsqueda, capítulos y páginas por
// GraphQL. Todo lo que caiga aquí es descargable: el servidor resuelve los
// retos de cada web y sirve las imágenes por su propio proxy.
//
// Variables: SUWAYOMI_URL (default http://127.0.0.1:4567),
//            SUWAYOMI_USER / SUWAYOMI_PASS (auth básica),
//            SUWAYOMI_EXTRA_PKG (pkgs añadidos a la lista base).
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');

const BASE = process.env.SUWAYOMI_URL || 'http://127.0.0.1:4567';
const USUARIO = process.env.SUWAYOMI_USER || 'botmanga';
const CLAVE = process.env.SUWAYOMI_PASS || 'eL-Pass-del-suwa-2026';
const AUTH = Buffer.from(`${USUARIO}:${CLAVE}`).toString('base64');

// pkgs que exploramos en cada búsqueda (cobertura amplia; los NSFW grandes se
// pueden añadir por env). VisorManga es espejo de ZonaTMO.
const PKGS_BASE = [   // orden = prioridad (los agregadores primero)
  'lectormangalat', 'mangasin', 'heavenmanga', 'kumanga', 'mundomanhwa',
  'tmomanhwa', 'mangamx', 'visormangaunoriginal', 'mangatv', 'leermangaesp',
  'mangasnosekai',
];
const pkgsActivos = () => new Set([...PKGS_BASE, ...(process.env.SUWAYOMI_EXTRA_PKG || '').split(',').filter(Boolean)]);

// ════════ transporte ════════
async function gql(query, variables = {}, reintentos = 1) {
  let ultimoErr;
  for (let i = 0; i <= reintentos; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 40000);
      const res = await fetch(`${BASE}/api/graphql`, {
        method: 'POST',
        headers: { authorization: `Basic ${AUTH}`, 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.errors?.length) throw new Error(json.errors[0].message);
      return json.data;
    } catch (e) {
      ultimoErr = e;
      if (i < reintentos) await new Promise(r => setTimeout(r, 800));
    }
  }
  throw ultimoErr;
}

const MUT_BUSCAR = `mutation($source: LongString!, $q: String!, $page: Int!) {
  fetchSourceManga(input:{source:$source, type: SEARCH, query:$q, page:$page}) {
    hasNextPage
    mangas { id title }
  }
}`;
const MUT_CAPS = `mutation($id: Int!) {
  fetchMangaAndChapters(input:{id:$id, fetchManga:true, fetchChapters:true}) {
    manga { title chapters { nodes { id chapterNumber name } } }
  }
}`;
const MUT_PAGINAS = `mutation($chapterId: Int!) {
  fetchChapterPages(input:{chapterId:$chapterId}) { pages }
}`;
const Q_CAPITULO = `query($id: Int!) {
  chapter(id:$id) { name chapterNumber manga { id title source { displayName } } }
}`;

// ════════ catálogo de fuentes ES ════════
let catalogo = null;   // [{id, nombre}]
let catalogoTs = 0;
const TTL_CATALOGO = 6 * 60 * 60 * 1000;

const limpiaNombre = s => String(s || '').replace(/\s*\(ES\)\s*$/i, '').trim();

async function disponible() {
  try {
    await gql('{ settings { port } }', {}, 0);
    return true;
  } catch (_) { return false; }
}

async function fuentes() {
  if (catalogo && Date.now() - catalogoTs < TTL_CATALOGO) return catalogo;
  const d = await gql(`{ sources(first: 120) { nodes { id displayName lang isNsfw } } }`);
  const quiero = pkgsActivos();
  const nodos = (d.sources?.nodes || [])
    .filter(s => (s.lang || '').toLowerCase() === 'es');
  // el id viene solo; para mapear al pkg pedimos la extensión de cada fuente
  const det = await gql(`{ sources(first: 120) { nodes { id extension { pkgName } isNsfw displayName } } }`)
    .catch(() => null);
  const mapa = {};
  for (const n of (det?.sources?.nodes || [])) mapa[n.id] = n;
  catalogo = nodos
    .map(s => ({
      id: s.id,
      nombre: limpiaNombre(mapa[s.id]?.displayName || s.displayName),
      pkg: String(mapa[s.id]?.extension?.pkgName || '').split('.').pop(),
      nsfw: !!s.isNsfw,
    }))
    .filter(s => s.pkg && quiero.has(s.pkg));
  catalogoTs = Date.now();
  return catalogo;
}

// ════════ búsqueda multi-fuente ════════
async function buscar(query) {
  const fns = await fuentes().catch(() => []);
  if (!fns.length) return [];
  const tareas = fns.map(async f => {
    const d = await gql(MUT_BUSCAR, { source: f.id, q: query, page: 1 });
    const m = (d.fetchSourceManga?.mangas || []).filter(x => x.title && String(x.title).trim());
    return m.map(x => ({
      id: `sw:${x.id}`,
      nombre: x.title,
      caps: 0,                       // se listan al elegir el título
      tipo: 'manga',
      imagen: '', rating: null, adulto: f.nsfw,
      fuente: f.nombre,
      ordenFuente: fns.indexOf(f),
    }));
  });
  const resultados = await Promise.allSettled(tareas);
  const plano = [];
  for (const r of resultados) {
    if (r.status === 'fulfilled') plano.push(...r.value);
    else if (process.env.DEBUG_MANGA) console.error('[SUWAYOMI] fuente falló:', r.reason?.message);
  }
  return plano.filter(m => m.nombre);   // alguna fuente devuelve filas sin título
}

// ════════ capítulos ════════
async function caps(mangaDbId) {
  const d = await gql(MUT_CAPS, { id: Number(mangaDbId) });
  const manga = d.fetchMangaAndChapters?.manga;
  const lista = (manga?.chapters?.nodes || [])
    .map(c => ({ numero: Number(c.chapterNumber) || 0, slug: `sw_c${c.id}` }))
    .sort((a, b) => b.numero - a.numero);
  return { nombre: manga?.title || 'Manga', caps: lista, fuente: 'Suwayomi' };
}

// ════════ páginas + descarga local (el proxy exige nuestra auth básica) ════════
const DIR_TEMP = process.env.BOT_TMP_DIR || '/root/mi-bot-admin/.bot-data/tmp';
fs.mkdirSync(DIR_TEMP, { recursive: true });

/** Baja las páginas del proxy a archivos locales y devuelve las rutas. */
async function paginas(chapterDbId) {
  const meta = await gql(Q_CAPITULO, { id: Number(chapterDbId) }).catch(() => null);
  const d = await gql(MUT_PAGINAS, { chapterId: Number(chapterDbId) });
  const rutas = d.fetchChapterPages?.pages || [];
  const nombre = meta?.chapter?.manga?.title || 'Manga';
  const fuente = limpiaNombre(meta?.chapter?.manga?.source?.displayName) || 'Suwayomi';
  const cap = meta?.chapter?.chapterNumber ?? '';

  const archivos = [];
  for (let i = 0; i < rutas.length; i++) {
    const destino = path.join(DIR_TEMP, `sw_${chapterDbId}_${String(i + 1).padStart(4, '0')}_${randomUUID().slice(0, 6)}.img`);
    const ok = await bajar(`${BASE}${rutas[i]}`, destino);
    if (ok) archivos.push(destino);
  }
  return {
    nombre,
    fuente,
    cap,
    imgs: archivos,
    total: rutas.length,
    limpieza: () => { for (const a of archivos) fs.rmSync(a, { force: true }); },
  };
}

async function bajar(url, destino) {
  for (let intento = 0; intento < 2; intento++) {
    try {
      const res = await fetch(url, { headers: { authorization: `Basic ${AUTH}` } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const datos = Buffer.from(await res.arrayBuffer());
      if (datos.length < 512) throw new Error('vacía');
      fs.writeFileSync(destino, datos);
      return destino;
    } catch (e) {
      if (intento) { if (process.env.DEBUG_MANGA) console.error('[SUWAYOMI] página falló:', url, e.message); }
      else await new Promise(r => setTimeout(r, 600));
    }
  }
  return null;
}

module.exports = { disponible, fuentes, buscar, caps, paginas };
