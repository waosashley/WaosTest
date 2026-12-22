const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const U = require('./utils');
const media = require('./media');

// Descargas guardadas: { siguiente, items: [{ id, nombre, archivo, mimetype, tipo, bytes, url, fecha }] }
const ARCHIVO = 'downloads.json';
const datos = U.loadJSON(ARCHIVO, { siguiente: 1, items: [] });
const guardar = () => U.saveJSON(ARCHIVO, datos);

const DIR = path.join(U.DATA_DIR, 'downloads');
const UA_NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
// Cabeceras de navegador completas: MediaFire responde 403 a peticiones con cabeceras mínimas
const CABECERAS_NAVEGADOR = {
  'User-Agent': UA_NAVEGADOR,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
};
if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });


// Bloquea hosts locales o de redes privadas para que el bot no alcance servicios internos del VPS
function hostPrivado(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
  if (net.isIP(h)) {
    if (h === '::1' || /^(fc|fd|fe80)/i.test(h)) return true;
    const p = h.split('.').map(Number);
    return p[0] === 127 || p[0] === 10 || p[0] === 0 || (p[0] === 192 && p[1] === 168)
      || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
  }
  return false;
}

// Valida la URL: solo http/https y host público. Devuelve la URL normalizada o null.
function validarUrl(texto) {
  let url;
  try { url = new URL(texto.trim()); } catch (e) { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (hostPrivado(url.hostname)) return null;
  return url.toString();
}

// Tipo de WhatsApp según el mimetype del archivo
const EXT_TIPO = {
  audio: ['.mp3', '.ogg', '.opus', '.m4a', '.wav', '.aac', '.flac'],
  image: ['.jpg', '.jpeg', '.png', '.gif', '.bmp'],
  video: ['.mp4', '.mkv', '.webm', '.avi', '.mov', '.3gp', '.m4v'],
};

// Tipo de WhatsApp: primero por el MIME; si es genérico (octet-stream, etc.), por la extensión del nombre
function tipoDe(mimetype, nombre = '') {
  const m = (mimetype || '').split(';')[0].trim().toLowerCase();
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('image/') && m !== 'image/webp') return 'image';
  if (m.startsWith('video/')) return 'video';
  const ext = path.extname(nombre).toLowerCase();
  const tipo = Object.keys(EXT_TIPO).find(t => EXT_TIPO[t].includes(ext));
  return tipo || 'document';
}

function nombreDesde(res, url) {
  const cd = res.headers.get('content-disposition') || '';
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  if (match) {
    try { return decodeURIComponent(match[1]).slice(0, 120); } catch (e) { return match[1].slice(0, 120); }
  }
  const ruta = path.basename(new URL(url).pathname);
  return (ruta || 'archivo').slice(0, 120);
}

// Busca en la página el botón de descarga (MediaFire usa #downloadButton) y devuelve su URL absoluta
function enlaceDirectoDesdeHtml(html, base) {
  const patrones = [
    /id="downloadButton"[^>]*href="([^"]+)"/i,
    /href="([^"]+)"[^>]*id="downloadButton"/i,
    /href="(https?:\/\/download[^"]+)"/i,
  ];
  for (const p of patrones) {
    const m = p.exec(html);
    if (m) {
      try {
        const absoluta = new URL(m[1].replace(/&amp;/g, '&'), base).toString();
        if (validarUrl(absoluta)) return absoluta;
      } catch (e) {}
    }
  }
  return null;
}

const EXT_MIME = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mov': 'video/quicktime', '.3gp': 'video/3gpp',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.aac': 'audio/aac',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
};
const LIMITE_YTDLP = '600M';
const TIMEOUT_YTDLP = 15 * 60 * 1000;

// Carpeta temporal propia para una descarga. Siempre hay que llamar a liberar() al terminar.
function carpetaTemporal() {
  fs.mkdirSync(U.TMP_DIR, { recursive: true });
  return fs.mkdtempSync(path.join(U.TMP_DIR, 'dl-'));
}

function liberar(temp) {
  try { fs.rmSync(temp.dir, { recursive: true, force: true }); } catch (e) {}
}

function registroTemporal(dir, ruta, nombre, mimetype, bytes, url) {
  return { dir, ruta, nombre, mimetype, tipo: tipoDe(mimetype, nombre), bytes, url };
}

// Facebook, TikTok, X/Twitter, Instagram y cualquier sitio que soporte yt-dlp
// Cloudflare (403 con reto anti-bot) se sortea suplantando un navegador; requiere curl_cffi instalado en el servidor.
const RE_CLOUDFLARE = /cloudflare|anti-bot|impersonat|HTTP Error 403/i;

async function descargarConYtdlp(url) {
  const dir = carpetaTemporal();
  const temp = { dir };
  const args = (extra = []) => [
    '--no-warnings', '--no-playlist', '--no-part', '--max-filesize', LIMITE_YTDLP,
    ...extra,
    '-f', 'b[ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b',
    '--merge-output-format', 'mp4',
    '-o', path.join(dir, '%(id)s.%(ext)s'),
    url,
  ];
  try {
    try {
      await media.correrYtdlp(args(), TIMEOUT_YTDLP);
    } catch (e) {
      if (!RE_CLOUDFLARE.test(e.message)) throw e;
      await media.correrYtdlp(args(['--impersonate', 'chrome']), TIMEOUT_YTDLP);
    }
    const ruta = fs.readdirSync(dir).map(f => path.join(dir, f)).find(f => fs.statSync(f).isFile());
    if (!ruta) throw new Error('No se generó ningún archivo.');
    const nombre = path.basename(ruta);
    const mimetype = EXT_MIME[path.extname(nombre).toLowerCase()] || 'application/octet-stream';
    return registroTemporal(dir, ruta, nombre, mimetype, fs.statSync(ruta).size, url);
  } catch (e) {
    liberar(temp);
    throw e;
  }
}

// Descarga HTTP directa con límite de tiempo. Muchos hosts (MediaFire) rechazan peticiones sin cabeceras de navegador.
async function descargarDirecto(url) {
  let final = url;
  let res = await fetch(url, { redirect: 'follow', headers: { ...CABECERAS_NAVEGADOR } });
  if (!res.ok) throw new Error(`El servidor respondió ${res.status} al abrir el enlace (${new URL(url).hostname}). MediaFire puede estar bloqueando la IP del VPS; prueba más tarde.`);
  // Páginas de compartir (MediaFire, etc.): si llega HTML, se busca el enlace directo del archivo
  if ((res.headers.get('content-type') || '').includes('text/html')) {
    const html = await res.text();
    const cookies = (res.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
    const directo = enlaceDirectoDesdeHtml(html, res.url || url);
    if (!directo) throw new Error('La página no contiene un enlace de descarga directo.');
    final = directo;
    const cabecerasDirecto = { ...CABECERAS_NAVEGADOR, Accept: '*/*', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'no-cors', Referer: res.url || url };
    if (cookies) cabecerasDirecto.Cookie = cookies;
    res = await fetch(directo, { redirect: 'follow', headers: cabecerasDirecto });
    if (!res.ok) throw new Error(`El servidor respondió ${res.status} al pedir el archivo (${new URL(directo).hostname}).`);
  }
  const mimetype = (res.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim();
  const nombre = nombreDesde(res, res.url || final);
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    chunks.push(chunk);
  }
  const dir = carpetaTemporal();
  const ruta = path.join(dir, crypto.randomBytes(8).toString('hex'));
  fs.writeFileSync(ruta, Buffer.concat(chunks));
  return registroTemporal(dir, ruta, nombre, mimetype, total, url);
}

// Obtiene el archivo en una carpeta temporal. Con generico=true, si yt-dlp no reconoce el enlace se intenta la descarga HTTP directa.
async function obtenerArchivo(texto, { generico = true } = {}) {
  const url = validarUrl(texto);
  if (!url) throw new Error('El enlace no es válido (solo http/https, sin direcciones internas).');
  try {
    return await descargarConYtdlp(url);
  } catch (e) {
    if (!generico || !/unsupported url/i.test(e.message)) throw e;
  }
  return descargarDirecto(url);
}

// Pasa el archivo temporal a la lista de descargas. Devuelve el registro guardado.
function guardarArchivo(temp) {
  const archivo = crypto.randomBytes(8).toString('hex') + path.extname(temp.nombre).slice(0, 10);
  fs.renameSync(temp.ruta, path.join(DIR, archivo));
  liberar(temp);
  const id = datos.siguiente;
  datos.siguiente += 1;
  const item = { id, nombre: temp.nombre, archivo, mimetype: temp.mimetype, tipo: temp.tipo, bytes: temp.bytes, url: temp.url, fecha: Date.now() };
  datos.items.push(item);
  guardar();
  return item;
}

// Descarga HTTP directa y la guarda (usado por !mediafire)
async function descargar(texto) {
  const url = validarUrl(texto);
  if (!url) throw new Error('El enlace no es válido (solo http/https, sin direcciones internas).');
  return guardarArchivo(await descargarDirecto(url));
}

// Borra la descarga y su archivo. Devuelve false si no existe.
function eliminar(id) {
  const item = obtener(id);
  if (!item) return false;
  try { fs.rmSync(path.join(DIR, item.archivo), { force: true }); } catch (e) {}
  datos.items = datos.items.filter(i => i.id !== id);
  guardar();
  return true;
}

function listar() {
  return datos.items;
}

// Archivos que ya existen en la carpeta de descargas del VPS (no los guarda el bot)
const CARPETA_EXTERNA = '/root/Downloads';
// Numeración estable: orden alfabético por nombre. Cada elemento se muestra como R<n>.
function listarExternos() {
  if (!fs.existsSync(CARPETA_EXTERNA)) return [];
  return fs.readdirSync(CARPETA_EXTERNA, { withFileTypes: true })
    .filter(e => e.isFile() && !e.name.startsWith('.'))
    .map(e => e.name)
    .sort((a, b) => a.localeCompare(b))
    .map((nombre, i) => {
      const ruta = path.join(CARPETA_EXTERNA, nombre);
      const mimetype = EXT_MIME[path.extname(nombre).toLowerCase()] || 'application/octet-stream';
      return { ref: `R${i + 1}`, nombre, ruta, mimetype, tipo: tipoDe(mimetype, nombre), bytes: fs.statSync(ruta).size };
    });
}

function obtenerExterno(ref) {
  const m = /^r(\d+)$/i.exec(String(ref || '').trim());
  if (!m) return null;
  return listarExternos()[Number(m[1]) - 1] || null;
}

function obtener(id) {
  return datos.items.find(i => i.id === id) || null;
}

function rutaDe(item) {
  return path.join(DIR, item.archivo);
}

// Solo hosts de MediaFire (página de compartir o enlace directo download*.mediafire.com)
function esMediafire(texto) {
  const url = validarUrl(texto);
  if (!url) return false;
  const host = new URL(url).hostname.toLowerCase();
  return host === 'mediafire.com' || host.endsWith('.mediafire.com');
}

module.exports = { descargar, obtenerArchivo, guardarArchivo, liberar, listar, listarExternos, obtenerExterno, obtener, rutaDe, eliminar, validarUrl, tipoDe, esMediafire };
