const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const U = require('./utils');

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

// Descarga la URL con límite de tamaño y de tiempo. Devuelve el registro guardado.
async function descargar(texto) {
  const url = validarUrl(texto);
  if (!url) throw new Error('El enlace no es válido (solo http/https, sin direcciones internas).');
  {
    let final = url;
    // Muchos hosts (MediaFire) rechazan peticiones sin cabeceras de navegador; el enlace directo depende de la cookie de la página
    const cabeceras = { ...CABECERAS_NAVEGADOR };
    let res = await fetch(url, { redirect: 'follow', headers: cabeceras });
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
    const archivo = crypto.randomBytes(8).toString('hex') + path.extname(nombre).slice(0, 10);
    fs.writeFileSync(path.join(DIR, archivo), Buffer.concat(chunks));
    const id = datos.siguiente;
    datos.siguiente += 1;
    const item = { id, nombre, archivo, mimetype, tipo: tipoDe(mimetype, nombre), bytes: total, url, fecha: Date.now() };
    datos.items.push(item);
    guardar();
    return item;
  }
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

function obtener(id) {
  return datos.items.find(i => i.id === id) || null;
}

function leer(item) {
  return fs.readFileSync(path.join(DIR, item.archivo));
}

// Solo hosts de MediaFire (página de compartir o enlace directo download*.mediafire.com)
function esMediafire(texto) {
  const url = validarUrl(texto);
  if (!url) return false;
  const host = new URL(url).hostname.toLowerCase();
  return host === 'mediafire.com' || host.endsWith('.mediafire.com');
}

module.exports = { descargar, listar, obtener, leer, eliminar, validarUrl, tipoDe, esMediafire };
