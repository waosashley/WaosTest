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
if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });

const MAX_BYTES = 100 * 1024 * 1024;
const TIMEOUT_MS = 5 * 60 * 1000;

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
function tipoDe(mimetype) {
  const m = (mimetype || '').split(';')[0].trim().toLowerCase();
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('image/') && m !== 'image/webp') return 'image';
  if (m.startsWith('video/')) return 'video';
  return 'document';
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

// Descarga la URL con límite de tamaño y de tiempo. Devuelve el registro guardado.
async function descargar(texto) {
  const url = validarUrl(texto);
  if (!url) throw new Error('El enlace no es válido (solo http/https, sin direcciones internas).');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`El servidor respondió ${res.status}.`);
    const tamano = Number(res.headers.get('content-length') || 0);
    if (tamano > MAX_BYTES) throw new Error('El archivo supera el límite de 100 MB.');
    const mimetype = (res.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim();
    const nombre = nombreDesde(res, url);
    const chunks = [];
    let total = 0;
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > MAX_BYTES) throw new Error('El archivo supera el límite de 100 MB.');
      chunks.push(chunk);
    }
    const archivo = crypto.randomBytes(8).toString('hex') + path.extname(nombre).slice(0, 10);
    fs.writeFileSync(path.join(DIR, archivo), Buffer.concat(chunks));
    const id = datos.siguiente;
    datos.siguiente += 1;
    const item = { id, nombre, archivo, mimetype, tipo: tipoDe(mimetype), bytes: total, url, fecha: Date.now() };
    datos.items.push(item);
    guardar();
    return item;
  } finally {
    clearTimeout(timer);
  }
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

module.exports = { descargar, listar, obtener, leer, validarUrl, tipoDe };
