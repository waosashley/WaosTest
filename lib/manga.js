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
// YUPMANGA (https://www.yupmanga.com) — flujo completo como el de la extensión
// oficial de Mihon/Tachiyomi (keiyoushi): búsqueda AJAX, listado paginado de
// capítulos y descarga por su proxy de imágenes con token + cookies. El
// desafío anti-bot se resuelve con chrome headless (lib/yup-challenge.js).
// Slug de capítulo: "ym:<clave>@<seriesId>"; el token vale unos minutos y se
// cachea para no gastar el cupo de lectura de invitados.
//
// PDF: PyMuPDF vía lib/manga_pdf.py (robusto con webp/jpeg/png).
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { DATA_DIR } = require('./datos');

const API = 'https://api.manhwaweb.com';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Mobile Safari/537.36';

const INMANGA = 'https://inmanga.com';
const INMANGA_CDN = 'https://cdn1.intomanga.com';
const YUPMANGA = 'https://www.yupmanga.com';

const PYTHON = process.env.PI_PYTHON || 'python3';

const norma = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Cuánto coincide un título con la consulta: 0 exacta, 1 empieza, 2 contiene (o tiene todas las palabras), 3 demás */
function coincidencia(nombre, query) {
  const n = norma(nombre), q = norma(query);
  if (!q) return 3;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.includes(q)) return 2;
  const palabras = new Set(n.split(' '));
  return q.split(' ').every(p => palabras.has(p)) ? 2 : 3;
}

function conLimite(promesa, ms, nombre) {
  let t;
  return Promise.race([
    promesa,
    new Promise((_, no) => { t = setTimeout(() => no(new Error(`${nombre} tardó demasiado`)), ms); }),
  ]).finally(() => clearTimeout(t));
}

/** Un solo capítulo por número: algunas webs repiten el mismo subido por varios grupos. */
function sinRepetir(caps) {
  const vistos = new Set();
  return caps.filter(c => !vistos.has(Number(c.numero)) && vistos.add(Number(c.numero)));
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
  const res = await fetch(`${INMANGA}/manga/consult`, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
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

// ══════════════ YUPMANGA ══════════════
const retoYup = require('./yup-challenge');

const CARITA_YM = 'YupManga';
let jarYup = new Map();          // cookies de sesión
let jarYupTs = 0;
const CLAVE_TOKENS = new Map();  // "sid|capitulo" → { chapterId, token, paginas, ts }
const TTL_TOKEN_YM = 8 * 60 * 1000;

function cabeceraYup(extra = {}) {
  const cookie = [...jarYup].map(([k, v]) => `${k}=${v}`).join('; ');
  return { 'user-agent': UA, ...(cookie ? { cookie } : {}), ...extra };
}

async function peticionYup(url, { metodo = 'GET', cuerpo, xhr = false, referencia, redirige = 'follow', tipo = 'texto' } = {}) {
  const cabeceras = cabeceraYup({
    ...(xhr ? { 'x-requested-with': 'XMLHttpRequest' } : {}),
    ...(referencia ? { referer: referencia } : {}),
    ...(cuerpo ? { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8' } : {}),
  });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { method: metodo, headers: cabeceras, body: cuerpo, redirect: redirige, signal: ctrl.signal });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      if (i > 0) jarYup.set(kv.slice(0, i), kv.slice(i + 1));
    }
    jarYupTs = Date.now();
    const dato = tipo === 'json' ? await res.json() : await res.text();
    return { status: res.status, dato, location: res.headers.get('location') || null };
  } finally { clearTimeout(t); }
}

async function conSesionYup() {
  if (jarYup.size && Date.now() - jarYupTs < 45 * 60 * 1000) return;
  await peticionYup(`${YUPMANGA}/`, { referencia: `${YUPMANGA}/` });
}

const FORMULARIO = o => new URLSearchParams(o).toString();

async function buscarYupmanga(query) {
  if (norma(query).length < 3) return [];   // el sitio exige ≥ 3 caracteres
  await conSesionYup();
  const { dato } = await peticionYup(`${YUPMANGA}/ajax/search_series.php?q=${encodeURIComponent(query)}`, {
    xhr: true, referencia: `${YUPMANGA}/`, tipo: 'json',
  });
  return (dato.series || []).slice(0, 10).map(s => ({
    id: `ym:${s.id}`,
    nombre: String(s.title || '').trim(),
    caps: 0,          // se llenan al elegir el título
    tipo: 'manga',
    descripcion: String(s.description || '').slice(0, 120),
    imagen: '', rating: null, adulto: false,
    fuente: CARITA_YM,
  }));
}

async function capsYupmanga(sid) {
  await conSesionYup();
  const caps = [];
  for (let pagina = 1; caps.length < 1500; pagina++) {
    const { dato } = await peticionYup(
      `${YUPMANGA}/ajax/load_chapters.php?series_id=${sid}&page=${pagina}&order=newest_first`,
      { xhr: true, referencia: `${YUPMANGA}/series.php?id=${sid}`, tipo: 'json' });
    const tarjetas = [...String(dato.html || '').matchAll(
      /<a href="#" data-chapter="[^"]+" data-chapter-key="([^"]+)" data-page="\d+" data-reader="[^"]+" data-pages="(\d+)"/g)];
    for (const t of tarjetas) caps.push({ numero: Number(t[1]) || 0, slug: `ym:${t[1]}@${sid}` });
    if (!String(dato.pagination || '').trim() || !tarjetas.length) break;
  }
  return caps.sort((a, b) => b.numero - a.numero);
}

/** Abre el capítulo (challenge → open → intersticial) y devuelve token + nº de páginas. */
async function tokenYupmanga(sid, claveCap, referencia) {
  const llave = `${sid}|${claveCap}`;
  const enCache = CLAVE_TOKENS.get(llave);
  if (enCache && Date.now() - enCache.ts < TTL_TOKEN_YM) return enCache;

  const { dato: reto } = await peticionYup(`${YUPMANGA}/ajax/get_challenge.php`, {
    metodo: 'POST', xhr: true, referencia,
    cuerpo: FORMULARIO({ chapter_key: claveCap, s: sid }),
    tipo: 'json',
  });
  if (!reto.success || !reto.challenge_id || !reto.challenge_js) throw new Error('YupManga no entregó desafío');

  const htmlSerie = await peticionYup(`${YUPMANGA}/series.php?id=${sid}`, { referencia: `${YUPMANGA}/` }).then(r => r.dato);
  let respuesta = '';
  try { respuesta = await retoYup.resolver(reto.challenge_js, `${YUPMANGA}/series.php?id=${sid}`, htmlSerie); } catch (e) {
    if (process.env.DEBUG_MANGA) console.error('[YUP] reto falló:', e.message);
  }
  if (!respuesta) respuesta = '0';   // último recurso: el servidor suele aceptarlo con token degradado
  if (process.env.DEBUG_MANGA) console.error('[YUP] respuesta del reto:', respuesta);

  const abierto = await peticionYup(`${YUPMANGA}/ajax/open_chapter.php`, {
    metodo: 'POST', xhr: true, referencia,
    cuerpo: FORMULARIO({ chapter_key: claveCap, s: sid, challenge_id: reto.challenge_id, answer: respuesta }),
    tipo: 'json',
  });
  if (abierto.status === 429) throw new Error('Límite de lectura de YupManga alcanzado; prueba en unas horas');
  const acceso = abierto.dato;
  if (!acceso.success || !acceso.token || acceso.chapter_id === undefined) {
    throw new Error(acceso.error || 'YupManga rechazó el acceso al capítulo');
  }

  // lector: directo, o detrás de la página de espera del anuncio
  const urlLector = `${YUPMANGA}/reader_v2.php?chapter=${acceso.chapter_id}&token=${acceso.token}&page=1`;
  let respuestaLector = await peticionYup(urlLector, { referencia, redirige: 'manual' });
  for (let salto = 0; salto < 4 && respuestaLector.status >= 300 && respuestaLector.status < 400 && respuestaLector.location; salto++) {
    const siguiente = new URL(respuestaLector.location, YUPMANGA).toString();
    if (process.env.DEBUG_MANGA) console.error('[YUP] salto del lector →', respuestaLector.status, siguiente);
    if (new URL(siguiente).pathname === '/box-modal.php') {
      await cruzarIntersticial(siguiente, acceso.chapter_id, respuestaLector.location);
      respuestaLector = await peticionYup(urlLector, { referencia: siguiente, redirige: 'manual' });
      continue;
    }
    respuestaLector = await peticionYup(siguiente, { referencia, redirige: 'manual' });
  }
  const htmlLector = respuestaLector.dato;
  if (process.env.DEBUG_MANGA) console.error('[YUP] lector final:', respuestaLector.status, String(htmlLector).length, 'bytes');
  const paginas = Number((String(htmlLector).match(/totalPages:\s*(\d+)/) || [])[1] || 0);
  if (!paginas) throw new Error('YupManga devolvió un lector vacío; reintenta en un minuto');

  const registro = { chapterId: acceso.chapter_id, token: acceso.token, paginas, ts: Date.now() };
  CLAVE_TOKENS.set(llave, registro);
  if (CLAVE_TOKENS.size > 200) CLAVE_TOKENS.delete(CLAVE_TOKENS.keys().next().value);
  return registro;
}

/** Página de espera del anuncio: hay que cumplir la cuenta atrás y confirmar por AJAX. */
async function cruzarIntersticial(urlBox, chapterId, referencia) {
  const { dato: html } = await peticionYup(urlBox, { referencia, redirige: 'manual' });
  const ticket = String(html).match(/adTicket\s*=\s*(\{[^}]*\})/);
  if (!ticket) return;
  let datosTicket;
  try { datosTicket = JSON.parse(ticket[1]); } catch (_) { return; }
  const cuenta = Number(String(html).match(/let\s+countdown\s*=\s*(\d+)/)?.[1] || 8);
  await new Promise(r => setTimeout(r, (cuenta + 1) * 1000));
  for (let i = 0; i < 3; i++) {
    const cuerpo = new URLSearchParams();
    cuerpo.append('identifier', 'chapter_entrance');
    cuerpo.append('chapter', String(datosTicket.chapter ?? ''));
    cuerpo.append('nonce', String(datosTicket.nonce ?? ''));
    const { status } = await peticionYup(`${YUPMANGA}/ajax/complete_ad_interstitial.php`, {
      metodo: 'POST', xhr: true, referencia: urlBox, cuerpo: cuerpo.toString(),
    });
    if (status !== 409) return;      // 409: la cuenta atrás del servidor aún no termina
    await new Promise(r => setTimeout(r, 1500));
  }
}

async function detalleYupmanga(sid) {
  await conSesionYup();
  const { dato: html } = await peticionYup(`${YUPMANGA}/series.php?id=${sid}`, { referencia: `${YUPMANGA}/` });
  const nombre = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1]?.replace(/<[^>]+>/g, '').trim()
    || (html.match(/<title>([^<|-]*)/) || [])[1]?.trim() || 'Manga';
  const caps = await capsYupmanga(sid);
  NOMBRES_YM.set(sid, nombre);
  return { id: `ym:${sid}`, nombre, caps, fuente: CARITA_YM };
}
const NOMBRES_YM = new Map();   // sid → nombre (para el título del PDF)

/** Páginas de un capítulo de YupManga: las baja en secuencia (el sitio bloquea
 *  ráfagas) a archivos temporales y devuelve las rutas listas para el PDF. */
async function imagenesCapYupmanga(sid, claveCap) {
  const { chapterId, token, paginas } = await tokenYupmanga(sid, claveCap, `${YUPMANGA}/series.php?id=${sid}`);
  const urls = Array.from({ length: Math.min(paginas, MAX_IMAGENES_POR_PDF) }, (_, i) =>
    `${YUPMANGA}/image-proxy-v2.php?chapter=${chapterId}&page=${i + 1}&token=${token}&context=reader`);
  const nombre = NOMBRES_YM.get(sid) || 'Manga';
  const base = path.join(DIR_TEMP, `yup_${sid}_${claveCap.replace(/\./g, '-')}_${randomUUID().slice(0, 8)}`);
  const archivos = [];
  const cookie = [...jarYup].map(([k, v]) => `${k}=${v}`).join('; ');
  const falladas = [];
  for (let i = 0; i < urls.length; i++) {
    const destino = `${base}_${String(i + 1).padStart(4, '0')}.img`;
    const datos = await bajarPaginaYup(urls[i], cookie, destino);
    if (datos) archivos.push(destino);
    else falladas.push(i + 1);
    if (i < urls.length - 1) await new Promise(r => setTimeout(r, PAUSA_YM));
  }
  return {
    nombre,
    cap: claveCap.replace(/\.00$/, ''),
    imgs: archivos,                 // rutas locales (manga_pdf las entiende)
    falladas: falladas.length,
    total: paginas,
    limpieza: () => { for (const a of archivos) fs.rmSync(a, { force: true }); },
  };
}
const PAUSA_YM = Number(process.env.MANGA_PDF_PAUSA || 0.75) * 1000;   // ms entre páginas
const DIR_TEMP = process.env.BOT_TMP_DIR || path.join(DATA_DIR, 'tmp');
fs.mkdirSync(DIR_TEMP, { recursive: true });

async function bajarPaginaYup(url, cookie, destino) {
  for (let intento = 0; intento < 2; intento++) {
    try {
      const res = await fetch(url, { headers: cabeceraYup({ referer: `${YUPMANGA}/reader_v2.php`, ...(cookie ? { cookie } : {}) }), signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const datos = Buffer.from(await res.arrayBuffer());
      if (datos.length < 512) throw new Error('respuesta diminuta');
      fs.writeFileSync(destino, datos);
      return destino;
    } catch (e) {
      if (process.env.DEBUG_MANGA) console.error('[YUP] página falló:', e.message);
      await new Promise(r => setTimeout(r, 2500));
    }
  }
  return null;
}

const LIMITE_FUENTE = 15000;   // lo que se espera por cada fuente en una búsqueda

/**
 * Busca en todas las fuentes en paralelo y junta los resultados, ordenados por
 * coincidencia. Si alguno se parece a la consulta, los que no se parecen sobran.
 * La lista lleva `fallidas`: cuántas fuentes no respondieron.
 */
async function buscarTodas(query) {
  const SW = require('./suwayomi');
  const fuentes = [
    ['ManhwaWeb', () => buscar(query).then(r => r.map(m => ({ ...m, fuente: 'ManhwaWeb' })))],
    ['InManga', () => buscarInmanga(query)],
    ['Suwayomi', () => SW.buscar(query)],   // extensiones de Mihon (una decena de webs más)
    [CARITA_YM, () => buscarYupmanga(query)],
  ];
  const resultados = await Promise.allSettled(fuentes.map(([nombre, f]) => conLimite(f(), LIMITE_FUENTE, nombre)));
  const vistos = new Set();
  let unidos = [];
  let fallidas = 0;
  resultados.forEach((r, i) => {
    if (r.status !== 'fulfilled') { fallidas++; console.error('[MANGA-FUENTE]', fuentes[i][0], r.reason?.message); return; }
    for (const m of r.value) {
      const clave = `${m.fuente}|${norma(m.nombre) || m.nombre}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      unidos.push({ ...m, puntuacion: coincidencia(m.nombre, query) });
    }
  });
  if (unidos.some(m => m.puntuacion < 3)) unidos = unidos.filter(m => m.puntuacion < 3);
  unidos.sort((a, b) => a.puntuacion - b.puntuacion);
  unidos.fallidas = fallidas;
  return unidos;
}

/** Junta el mismo título de varias webs: [{ ...principal, fuentes: [resultado, …] }] */
function agrupar(resultados) {
  const grupos = new Map();
  for (const m of resultados) {
    const clave = norma(m.nombre) || m.nombre;
    if (grupos.has(clave)) grupos.get(clave).fuentes.push(m);
    else grupos.set(clave, { ...m, fuentes: [m] });
  }
  return [...grupos.values()].map(g => ({
    ...g,
    caps: Math.max(...g.fuentes.map(f => f.caps || 0)),
    adulto: g.fuentes.some(f => f.adulto),
  }));
}

/** Detalle unificado según el prefijo del id ("im:guid", "ym:sid", "sw:mangaDb"; los tres admiten ":nombre" detrás) */
async function detalle(id) {
  const d = await detalleCrudo(id);
  return { ...d, caps: sinRepetir(d.caps) };
}

async function detalleCrudo(id) {
  if (id.startsWith('sw:')) {
    const SW = require('./suwayomi');
    const d = await SW.caps(id.split(':')[1]);
    return { id, nombre: d.nombre, caps: d.caps, fuente: d.fuente || 'Suwayomi' };
  }
  if (id.startsWith('im:')) {
    const [, guid, nombreCod] = id.split(':');
    const caps = await capsInmanga(guid);
    return { id, nombre: nombreCod ? decodeURIComponent(nombreCod) : 'Manga', caps, fuente: 'InManga' };
  }
  if (id.startsWith('ym:')) {
    const [, sid, nombreCod] = id.split(':');
    const d = await detalleYupmanga(sid);
    if (nombreCod) d.nombre = decodeURIComponent(nombreCod);
    return { ...d, id };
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

/** Imágenes de un capítulo, dado su slug (ManhwaWeb "id-N_01", InManga "im_<capGuid>"
 *  o YupManga "ym:<clave>@<seriesId>"). El campo extra, si viene, contiene cabeceras
 *  adicionales (cookies) con las que habrá que bajar las imágenes. */
async function imagenesCap(slug) {
  const sw = String(slug).match(/^sw_c(\d+)$/);
  if (sw) return require('./suwayomi').paginas(sw[1]);
  const m = String(slug).match(/^im_([0-9a-f-]{32,45})$/i);
  if (m) return imagenesCapInmanga(m[1]);
  const ym = String(slug).match(/^ym:([A-Za-z0-9_.-]+)@(\w+)$/);
  if (ym) return imagenesCapYupmanga(ym[2], ym[1]);
  const d = await fetchJson(`${API}/chapters/see_new/${encodeURIComponent(slug)}`);
  const imgs = Array.isArray(d.img) ? d.img : [];
  return { nombre: d.name || '', cap: d.chapter, imgs };
}

// ======================= PDF =======================
// manga_pdf.py baja las imágenes, corta las tiras largas en páginas legibles y compone el PDF.
const SCRIPT_PDF = path.join(__dirname, 'manga_pdf.py');

/** Devuelve { pages, errores }. Con pages 0 no se pudo cargar ninguna imagen y no hay PDF.
 *  CabecerasExtra: { cookie } u otras necesarias para el origen de las imágenes. */
function generarPdf(imagenes, salida, titulo, cabecerasExtra = null) {
  return new Promise((resolve, reject) => {
    const args = [SCRIPT_PDF, salida, titulo || 'Manga'];
    if (cabecerasExtra) {
      const rutaCab = `${salida}.hdr.json`;
      fs.writeFileSync(rutaCab, JSON.stringify(cabecerasExtra));
      args.push(rutaCab);
    }
    const p = spawn(PYTHON, args, {
      timeout: 5 * 60 * 1000, killSignal: 'SIGKILL',
      stdio: ['pipe', 'pipe', 'pipe'],
      // YupManga limita a ~1 petición/seg (igual que su extensión oficial)
      env: cabecerasExtra ? { ...process.env, MANGA_PDF_PAUSA: process.env.MANGA_PDF_PAUSA || '1.05' } : process.env,
    });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.stdin.on('error', () => {});
    p.on('error', reject);
    p.on('close', (code, senal) => {
      if (cabecerasExtra) fs.rmSync(args[args.length - 1], { force: true });
      if (senal) return reject(new Error('el PDF tardó demasiado en montarse'));
      if (code !== 0) return reject(new Error(`pdf exit=${code}: ${(err || out).trim().slice(-180)}`));
      try { resolve(JSON.parse(out)); } catch (e) { reject(e); }
    });
    p.stdin.end(JSON.stringify(imagenes));
  });
}

// Límite de imágenes por PDF, para no reventar WhatsApp
const MAX_IMAGENES_POR_PDF = 220;

module.exports = { buscar, buscarTodas, agrupar, conLimite, detalle, imagenesCap, generarPdf, MAX_IMAGENES_POR_PDF, API };
