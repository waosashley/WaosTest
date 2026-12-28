// Scraper de PoseidonHD2 (Next.js) para películas en español.
//   buscar(q)      → [{ tmdb, slug, titulo, año }]
//   detalle(slug)  → { titulo, sinopsis, poster, backdrop, runtime, embeds: [{idioma, calidad, proveedor, url}] }
// Los "embeds" son player.php?h=... (anonimizador a voe/dood/streamwish/streamtape/etc).
const HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36',
  'accept-language': 'es-ES,es;q=0.9',
};

async function fetchHtml(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.text();
}

async function buscar(q, tipo = 'pelicula') {
  const html = await fetchHtml(`https://www.poseidonhd2.co/search?q=${encodeURIComponent(q)}`);
  const salida = [];
  const patron = tipo === 'pelicula'
    ? /href="\/pelicula\/(\d+)\/([a-z0-9-]+)"/g
    : /href="\/serie\/(\d+)\/([a-z0-9-]+)"/g;
  const vistos = new Set();
  for (const m of html.matchAll(patron)) {
    const clave = `${m[1]}/${m[2]}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const nice = m[2].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    salida.push({ tmdb: m[1], slug: m[2], titulo: nice, url: `/${tipo}/${clave}` });
    if (salida.length >= 20) break;
  }
  return salida;
}

function extraerEmbeds(html) {
  // estructura mapeada experimentalmente:
  //   <div class="_1R6bW_0"><span>Idioma<span>CALIDAD X</span></span></div>
  //   ... <li data-tr="https://player.poseidonhd2.co/player.php?h=..."> <span>N. provider - QUALITY</span>
  const out = [];
  const headers = [];
  for (const m of html.matchAll(/<div class="_1R6bW_0">/g)) headers.push(m.index);
  headers.push(html.length);
  for (let h = 0; h < headers.length - 1; h++) {
    const chunk = html.slice(headers[h], headers[h + 1]);
    const langM = chunk.match(/_1R6bW_0[^>]*><span>([^<]+)/);
    const idioma = langM ? langM[1].trim() : '?';
    const provs = new Set();
    for (const om of chunk.matchAll(/data-tr="([^"]+)"/g)) {
      if (provs.has(om[1])) continue;
      provs.add(om[1]);
      const after = chunk.slice(chunk.indexOf(om[0]) + om[0].length, chunk.indexOf(om[0]) + om[0].length + 240);
      const lbl = after.match(/<span class="cdtr"><span>([\s\S]{3,120}?)<\/span>/);
      const proveedor = lbl ? lbl[1].replace(/<!--\s*-->/g, '').replace(/\s+/g, ' ').trim() : '';
      out.push({ idioma, proveedor, url: om[1] });
    }
  }
  return out;
}

async function detallePelicula(url) {
  const html = await fetchHtml(`https://www.poseidonhd2.co${url}`);
  const nm = html.match(new RegExp('<script id="__NEXT_DATA__" type="application/json">([\\s\\S]*?)<\\/script>'));
  let info = {};
  if (nm) {
    try {
      const d = JSON.parse(nm[1]).props?.pageProps?.thisMovie || {};
      info = {
        titulo: d.titles?.name || '',
        anio: (d.releaseDate || '').slice(0, 4),
        sinopsis: (d.overview || '').slice(0, 300),
        poster: d.images?.poster || '',
        runtime: d.runtime || null,
      };
    } catch (_) {}
  }
  const embeds = extraerEmbeds(html);
  // Priorizar: Español Latino > Español > Subtitulado; dentro de cada idioma los que tengan descarga directa (dood/streamwish)
  const ordenIdioma = { 'Español Latino': 0, 'Español': 1, 'Subtitulado': 2 };
  embeds.sort((a, b) => (ordenIdioma[a.idioma] ?? 9) - (ordenIdioma[b.idioma] ?? 9));
  return { ...info, embeds };
}

// Anchors de descarga: player.php?h=NN → (page player) url= "url = ..."  
async function resolverEmbed(embedUrl) {
  const html = await fetchHtml(embedUrl).catch(() => '');
  const dst = html.match(/url\s*=\s*"([^"]+)"/);
  const iframe = html.match(/<iframe[^>]*src="([^"]+)"/);
  const destino = (dst && dst[1]) || (iframe && iframe[1]) || '';
  return destino;
}

// ── Resolver el M3U8 real de un embed con navegador headless ──
// Necesita playwright-core + Chromium (npm i playwright-core && npx playwright install chromium).
// Devuelve { m3u8, host } o null. Cachea 10 min por URL.
let _chromium = null;
const m3u8Cache = new Map();

async function chromiumLib() {
  if (!_chromium) {
    try { _chromium = require('playwright-core'); } catch (_) { return null; }
  }
  return _chromium;
}

async function resolverM3U8(embedUrl, { timeoutMs = 45000 } = {}) {
  const cacheado = m3u8Cache.get(embedUrl);
  if (cacheado && Date.now() - cacheado.ts < 10 * 60 * 1000) return cacheado.val;
  const pw = await chromiumLib();
  if (!pw) { m3u8Cache.set(embedUrl, { ts: Date.now(), val: null }); return null; }
  const val = await new Promise(async resolve => {
    let browser;
    const t = setTimeout(() => resolve(null), timeoutMs);
    try {
      browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
      const ctx = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        viewport: { width: 1280, height: 720 },
      });
      await ctx.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => undefined }); });
      const page = await ctx.newPage();
      let hallado = null;
      page.on('request', r => {
        const u = r.url();
        // HLS preferido; placeholder estático doo.lat/public/video.mp4 descartado (es el trailer/ad universal)
if (!hallado && /(master\.txt|master\.m3u8|index\.m3u8|\/hls\/.*\/index-|download.*mp4|deliver.*mp4)/i.test(u)) hallado = u;
if (!hallado && /\.mp4/i.test(u) && !/doo\.lat\/public\/video\.mp4/.test(u)) hallado = hallado || u;
      });
      await page.goto(embedUrl, { waitUntil: 'load', timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(5000).catch(() => {});
      // fase 1: clicks suaves en todos los frames repetidamente hasta ver HLS (máx ~60s total)
      for (let round = 0; round < 6 && !hallado; round++) {
        await page.waitForTimeout(5000).catch(() => {});
        for (const fr of page.frames()) {
          try {
            const bt = await fr.$('.es-bigplay, #player-button, #start, .vjs-big-play-button, .jw-icon-display').catch(() => null);
            if (bt) await bt.click({ force: true, timeout: 1500 }).catch(() => {});
          } catch (_) {}
        }
      }
      // seguir el PRIMER iframe externo (embed real) si el player.php sólo hace de wrapper
      const extIframe = await page.evaluate(() => [...document.querySelectorAll('iframe')].map(f => f.src).filter(s => s && !s.includes('poseidonhd2') && !s.startsWith('blob:') && !s.startsWith('javascript:'))[0]).catch(() => null);
      if (extIframe && !hallado) await page.goto(extIframe, { waitUntil: 'load', timeout: 30000 }).catch(() => {});
      // (la fase 1 anterior ya hizo los clicks necesarios)
      if (hallado) {
        const match = hallado.match(/^(https:\/\/[^\/]+)\//);
        resolve({ m3u8: hallado, host: match ? match[1] : '' });
      } else resolve(null);
      clearTimeout(t);
    } catch (_) { clearTimeout(t); resolve(null); }
    finally { if (browser) await browser.close().catch(() => {}); }
  });
  m3u8Cache.set(embedUrl, { ts: Date.now(), val });
  if (m3u8Cache.size > 60) m3u8Cache.delete(m3u8Cache.keys().next().value);
  return val;
}

/** Descarga un HLS (m3u8) a mp4 con ffmpeg. Devuelve la ruta. */
async function descargarHls(m3u8Url, salida, { maxSegundos = 0, calidades = '720p' } = {}) {
  const ffmod = require('./ffmpeg');
  if (!ffmod.FFMPEG) throw new Error('ffmpeg no disponible');
  const { spawn } = require('child_process');
  const esMp4 = /\.mp4(\?|$)/i.test(m3u8Url);
  const destino = esMp4 ? m3u8Url : m3u8Url.replace('/master.txt', `/index-s${calidades}-v1.txt`);
  const args = ['-y', '-v', 'error'];
  if (esMp4) {
    // mp4 directo: sólo cabeceras
    args.push('-user_agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131',
              '-headers', 'Referer: https://www.poseidonhd2.co/');
  } else {
    // HLS con segmentos camuflados
    args.push('-extension_picky', '0', '-allowed_extensions', 'ALL',
              '-protocol_whitelist', 'file,http,https,tcp,tls,crypto',
              '-headers', 'Referer: https://earnsharing-embed.com/');
  }
  args.push('-i', destino);
  if (maxSegundos > 0) args.push('-t', String(maxSegundos));
  args.push('-c', 'copy', salida);
  return new Promise((resolve, reject) => {
    const p = spawn(ffmod.FFMPEG, args, { stdio: ['ignore', 'inherit', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { if (err.length < 800) err += d; });
    p.on('error', reject);
    p.on('close', code => (code === 0 ? resolve(salida) : reject(new Error(`ffmpeg ${code}: ${err.slice(-220)}`))));
  });
}

module.exports = { buscar, detallePelicula, resolverEmbed, resolverM3U8, descargarHls };
