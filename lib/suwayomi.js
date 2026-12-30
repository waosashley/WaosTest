// Cliente de Suwayomi-Server: ejecuta en el VPS las extensiones oficiales de
// Mihon/Tachiyomi (repo keiyoushi) y expone búsqueda, capítulos y páginas por
// GraphQL. Todo lo que caiga aquí es descargable: el servidor resuelve los
// retos de cada web y sirve las imágenes por su propio proxy.
//
// Variables: SUWAYOMI_URL (default http://127.0.0.1:4567),
//            SUWAYOMI_USER / SUWAYOMI_PASS (auth básica; si faltan, se leen de
//            suwayomi.json en la carpeta de datos: { "usuario", "clave" }),
//            SUWAYOMI_EXTRA_PKG (pkgs añadidos a la lista base).
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');
const { DATA_DIR } = require('./datos');

const BASE = process.env.SUWAYOMI_URL || 'http://127.0.0.1:4567';
function cabeceraAuth() {
  const guardado = leerCredenciales();
  const usuario = process.env.SUWAYOMI_USER || guardado.usuario;
  const clave = process.env.SUWAYOMI_PASS || guardado.clave;
  return usuario && clave ? { authorization: `Basic ${Buffer.from(`${usuario}:${clave}`).toString('base64')}` } : {};
}
function leerCredenciales() {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'suwayomi.json'), 'utf8')) || {}; } catch (_) { return {}; }
}
const AUTH = cabeceraAuth();

// pkgs que exploramos en cada búsqueda (cobertura amplia; los NSFW grandes se
// pueden añadir por env). VisorManga es espejo de ZonaTMO.
const PKGS_BASE = [   // orden = prioridad (los agregadores primero)
  'lectormangalat', 'mangasin', 'heavenmanga', 'kumanga', 'mundomanhwa',
  'tmomanhwa', 'mangamx', 'visormangaunoriginal', 'mangatv', 'leermangaesp',
  'mangasnosekai',
];
const pkgsActivos = () => new Set([...PKGS_BASE, ...(process.env.SUWAYOMI_EXTRA_PKG || '').split(',').filter(Boolean)]);

// ════════ transporte ════════
async function gql(query, variables = {}, reintentos = 1, espera = 40000) {
  let ultimoErr;
  for (let i = 0; i <= reintentos; i++) {
    try {
      const res = await fetch(`${BASE}/api/graphql`, {
        method: 'POST',
        headers: { ...AUTH, 'content-type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(espera),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.errors?.length) throw new Error(String(json.errors[0].message).split('\n')[0]);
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
    manga { title source { displayName } chapters { nodes { id chapterNumber name } } }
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
    await gql('{ settings { port } }', {}, 0, 3000);
    return true;
  } catch (_) { return false; }
}

async function fuentes() {
  if (catalogo && Date.now() - catalogoTs < TTL_CATALOGO) return catalogo;
  const d = await gql('{ sources(first: 120) { nodes { id displayName lang isNsfw extension { pkgName } } } }', {}, 0, 10000);
  const orden = [...pkgsActivos()];
  const lista = (d.sources?.nodes || [])
    .filter(s => (s.lang || '').toLowerCase() === 'es')
    .map(s => ({
      id: s.id,
      nombre: limpiaNombre(s.displayName),
      pkg: String(s.extension?.pkgName || '').split('.').pop(),
      nsfw: !!s.isNsfw,
    }))
    .filter(s => orden.includes(s.pkg))
    .sort((a, b) => orden.indexOf(a.pkg) - orden.indexOf(b.pkg));
  if (!lista.length) return [];   // recién arrancado puede no haberlas cargado: no se guarda
  catalogo = lista;
  catalogoTs = Date.now();
  return catalogo;
}

// ════════ búsqueda multi-fuente ════════
const ESPERA_BUSQUEDA = 12000;   // una web colgada no retrasa a las demás

async function buscar(query) {
  const fns = await fuentes();
  if (!fns.length) return [];
  const tareas = fns.map(async f => {
    const d = await gql(MUT_BUSCAR, { source: f.id, q: query, page: 1 }, 0, ESPERA_BUSQUEDA);
    const m = (d.fetchSourceManga?.mangas || []).filter(x => x.title && String(x.title).trim());
    return m.map(x => ({
      id: `sw:${x.id}`,
      nombre: x.title,
      caps: 0,                       // se listan al elegir el título
      tipo: 'manga',
      imagen: '', rating: null,
      adulto: false,                 // la extensión solo marca la web entera, no el título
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
  if (resultados.every(r => r.status === 'rejected')) throw new Error('Suwayomi: ninguna fuente respondió');
  return plano.filter(m => m.nombre);   // alguna fuente devuelve filas sin título
}

// ════════ capítulos ════════
async function caps(mangaDbId) {
  const d = await gql(MUT_CAPS, { id: Number(mangaDbId) });
  const manga = d.fetchMangaAndChapters?.manga;
  const lista = (manga?.chapters?.nodes || [])
    .map(c => ({ numero: numeroCapitulo(c), slug: `sw_c${c.id}` }))
    .sort((a, b) => b.numero - a.numero);
  return { nombre: manga?.title || 'Manga', caps: lista, fuente: limpiaNombre(manga?.source?.displayName) || 'Suwayomi' };
}

/** Suwayomi pone -1 cuando no reconoce el número: se busca en el nombre (0 = capítulo único). */
function numeroCapitulo({ chapterNumber, name }) {
  const n = Number(chapterNumber);
  if (n >= 0) return Math.round(n * 1000) / 1000;
  return Number((String(name || '').match(/\d+(?:\.\d+)?/) || [])[0]) || 0;
}

// ════════ páginas + descarga local (el proxy exige nuestra auth básica) ════════
const DIR_TEMP = process.env.BOT_TMP_DIR || path.join(DATA_DIR, 'tmp');
fs.mkdirSync(DIR_TEMP, { recursive: true });

/** Baja las páginas del proxy a archivos locales y devuelve las rutas. */
async function paginas(chapterDbId) {
  const meta = await gql(Q_CAPITULO, { id: Number(chapterDbId) }).catch(() => null);
  const d = await gql(MUT_PAGINAS, { chapterId: Number(chapterDbId) });
  const rutas = d.fetchChapterPages?.pages || [];
  const nombre = meta?.chapter?.manga?.title || 'Manga';
  const fuente = limpiaNombre(meta?.chapter?.manga?.source?.displayName) || 'Suwayomi';
  const cap = meta?.chapter?.chapterNumber ?? '';

  const base = path.join(DIR_TEMP, `sw_${chapterDbId}_${randomUUID().slice(0, 8)}`);
  const bajadas = new Array(rutas.length).fill(null);   // conserva el orden de lectura
  let siguiente = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (siguiente < rutas.length) {
      const i = siguiente++;
      bajadas[i] = await bajar(`${BASE}${rutas[i]}`, `${base}_${String(i + 1).padStart(4, '0')}.img`);
    }
  }));
  const archivos = bajadas.filter(Boolean);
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
      const res = await fetch(url, { headers: AUTH, signal: AbortSignal.timeout(30000) });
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
