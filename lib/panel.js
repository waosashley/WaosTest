const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { abrirTunel } = require('./tunel');
const Datos = require('./panel-datos');
const Analiticas = require('./panel-analiticas');
const Stickers = require('./panel-stickers');
const PClub = require('./pclub');

// Panel web del bot: servidor en 127.0.0.1 ← túnel HTTPS de cloudflared.
// El enlace lleva una clave de un solo uso, que se cambia por una cookie de sesión.
const PAGINA = path.join(__dirname, '..', 'panel', 'index.html');
const INACTIVIDAD_MS = 30 * 60 * 1000;
const CLAVE_MS = 10 * 60 * 1000;
const MAX_CUERPO = 2 * 1024 * 1024;
const MAX_IMAGEN = 10 * 1024 * 1024;
const PROCESO_PM2 = 'ashp-bot';
const COOKIE = '__Host-panel';
const TIPOS = { s: 'image/webp', a: 'audio/ogg', i: 'image/jpeg' };

let plugins = new Map();
let obtenerSock = () => null;
let panel = null; // { servidor, tunel, url, claves, sesiones, reloj, lista }

const resumen = clave => createHash('sha256').update(String(clave)).digest('hex');

function preparar(losPlugins, getSock) {
  plugins = losPlugins;
  obtenerSock = getSock;
}

function caducar(p, ahora = Date.now()) {
  for (const [k, hasta] of p.claves) if (hasta <= ahora) p.claves.delete(k);
  for (const [k, ultimo] of p.sesiones) if (ahora - ultimo > INACTIVIDAD_MS) p.sesiones.delete(k);
  if (!p.claves.size && !p.sesiones.size) cerrar(p);
}

function cerrar(p = panel) {
  if (!p) return false;
  clearInterval(p.reloj);
  p.claves.clear();
  p.sesiones.clear();
  Stickers.olvidarCapas();
  p.tunel?.cerrar();
  p.servidor?.close();
  p.servidor?.closeAllConnections();
  if (panel === p) panel = null;
  return true;
}

function cabeceras(res, nonce = '') {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Content-Security-Policy', [
    "default-src 'none'", `script-src 'nonce-${nonce}'`, "style-src 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com', "img-src 'self' blob:", "media-src 'self'", "connect-src 'self'",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join('; '));
}

function json(res, codigo, datos) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(datos));
}

async function leerCuerpo(req, max, aviso) {
  const partes = [];
  let total = 0;
  for await (const parte of req) {
    total += parte.length;
    if (total > max) throw new Datos.ErrorPanel(aviso);
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

async function cuerpo(req) {
  const datos = await leerCuerpo(req, MAX_CUERPO, 'Son demasiados cambios a la vez.');
  try { return JSON.parse(datos.toString('utf8')) || {}; }
  catch { throw new Datos.ErrorPanel('La petición no es válida.'); }
}

function entrar(p, res, clave) {
  const k = resumen(clave);
  if (!(p.claves.get(k) > Date.now())) return json(res, 401, { error: 'Este enlace ya se usó o caducó.' });
  p.claves.delete(k);
  const sesion = randomBytes(32).toString('hex');
  p.sesiones.set(resumen(sesion), Date.now());
  res.setHeader('Set-Cookie', `${COOKIE}=${sesion}; Path=/; HttpOnly; Secure; SameSite=Strict`);
  json(res, 200, { ok: true });
}

// Las consultas automáticas de la página no cuentan como uso
function sesionValida(p, req) {
  const cookie = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`));
  const k = cookie && resumen(cookie.slice(COOKIE.length + 1));
  const ultimo = k && p.sesiones.get(k);
  if (!ultimo || Date.now() - ultimo > INACTIVIDAD_MS) return false;
  if (!req.headers['x-auto']) p.sesiones.set(k, Date.now());
  return true;
}

function reiniciar() {
  spawn('pm2', ['restart', PROCESO_PM2, '--update-env'], { detached: true, stdio: 'ignore' })
    .on('error', e => console.error('[PANEL] reinicio', e.message)).unref();
}

async function accion(sock, { a, grupo }) {
  if (a === 'olvidar') {
    if (!(await Datos.gruposDelBot(sock)).some(g => g.id === grupo)) throw new Datos.ErrorPanel('Ese grupo ya no está en el bot.');
    return PClub.olvidar(grupo);
  }
  if (a === 'reiniciar') return void setTimeout(module.exports.reiniciar, 500);
  throw new Datos.ErrorPanel('Esa acción no existe.');
}

async function atender(p, req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://panel');
  if (req.method === 'GET' && pathname === '/') {
    const nonce = randomBytes(16).toString('base64');
    cabeceras(res, nonce);
    const html = fs.readFileSync(PAGINA, 'utf8').replace('<html lang="es">', '<html lang="es" data-vivo>').replace('<script>', `<script nonce="${nonce}">`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  cabeceras(res);
  // Otra página no puede mandar esta cabecera sin permiso, así que no puede actuar con la sesión abierta
  if (req.method === 'POST' && req.headers['x-panel'] !== '1') return json(res, 403, { error: 'Petición no permitida.' });
  if (req.method === 'POST' && pathname === '/api/entrar') return entrar(p, res, (await cuerpo(req)).clave);
  if (!sesionValida(p, req)) return json(res, 401, { error: 'La sesión terminó.' });

  const media = req.method === 'GET' && /^\/media\/([sai])\/([0-9a-f]{64})$/.exec(pathname);
  if (media) {
    const ruta = Datos.mediaBaneada(media[1], media[2]);
    if (!ruta) return json(res, 404, { error: 'No existe.' });
    const datos = fs.readFileSync(ruta);
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.writeHead(200, { 'Content-Type': TIPOS[media[1]], 'Content-Length': datos.length });
    return res.end(datos);
  }

  // Editor de stickers custom: no necesita la conexión con WhatsApp
  const custom = req.method === 'GET' && /^\/media\/([cl])\/([^/]{1,60})$/.exec(pathname);
  if (custom) {
    let cmd = null;
    try { cmd = decodeURIComponent(custom[2]); } catch { /* nombre mal escrito */ }
    const ruta = Stickers.archivo(custom[1], cmd);
    if (!ruta) return json(res, 404, { error: 'No existe.' });
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(fs.readFileSync(ruta));
  }
  if (req.method === 'GET' && pathname === '/api/stickers') return json(res, 200, Stickers.listar());
  if (req.method === 'POST' && pathname === '/api/stickers/imagen') {
    return json(res, 200, await Stickers.subir(await leerCuerpo(req, MAX_IMAGEN, 'La imagen pesa demasiado (máximo 10 MB).')));
  }
  if (req.method === 'POST' && pathname === '/api/stickers/vista') {
    const imagen = await Stickers.vista(await cuerpo(req));
    res.writeHead(200, { 'Content-Type': 'image/webp' });
    return res.end(imagen);
  }
  if (req.method === 'POST' && pathname === '/api/stickers/guardar') {
    await Stickers.guardar(plugins, await cuerpo(req));
    return json(res, 200, Stickers.listar());
  }
  if (req.method === 'POST' && pathname === '/api/stickers/borrar') {
    Stickers.borrar(await cuerpo(req));
    return json(res, 200, Stickers.listar());
  }

  const sock = obtenerSock();
  if (req.method === 'GET' && pathname === '/api/estado') return json(res, 200, Analiticas.estado(sock));
  if (!sock?.user) throw new Datos.ErrorPanel('El bot se está conectando a WhatsApp. Prueba en unos segundos.');
  if (req.method === 'GET' && pathname === '/api/datos') {
    return json(res, 200, { S: await Datos.leer(sock), cmds: Datos.comandos(plugins) });
  }
  if (req.method === 'GET' && pathname === '/api/analiticas') {
    const nombres = Object.fromEntries((await Datos.gruposDelBot(sock)).map(g => [g.id, g.subject || 'Grupo sin nombre']));
    return json(res, 200, Analiticas.actividad(plugins, nombres, searchParams.get('dias') === '30' ? 30 : 7));
  }
  if (req.method === 'POST' && pathname === '/api/guardar') {
    await Datos.guardar(sock, plugins, await cuerpo(req));
    return json(res, 200, { S: await Datos.leer(sock) });
  }
  if (req.method === 'POST' && pathname === '/api/accion') {
    await accion(sock, await cuerpo(req));
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'No existe.' });
}

async function abrir(p) {
  p.servidor = http.createServer((req, res) => {
    atender(p, req, res).catch(e => {
      const conocido = e instanceof Datos.ErrorPanel;
      if (!conocido) console.error('[PANEL]', e);
      if (res.headersSent) return res.destroy();
      json(res, conocido ? 400 : 500, { error: conocido ? e.message : 'Algo falló en el bot. Mira los logs.' });
    });
  });
  await new Promise((resolver, rechazar) => p.servidor.once('error', rechazar).listen(0, '127.0.0.1', resolver));
  const tunel = await abrirTunel(p.servidor.address().port, '/');
  p.tunel = tunel;
  if (panel !== p) { tunel.cerrar(); throw new Error('el panel se cerró antes de estar listo'); }
  tunel.proceso.on('exit', () => cerrar(p));
  p.reloj = setInterval(() => caducar(p), 60 * 1000);
  p.reloj.unref();
  p.url = tunel.url;
}

// Abre el panel si hace falta y devuelve un enlace nuevo, que sirve una sola vez
async function enlace() {
  if (!panel) {
    const nuevo = { claves: new Map(), sesiones: new Map() };
    panel = nuevo;
    nuevo.lista = abrir(nuevo).catch(e => { cerrar(nuevo); throw e; });
  }
  const p = panel;
  await p.lista;
  if (panel !== p) throw new Error('el panel se cerró antes de estar listo');
  const clave = randomBytes(24).toString('hex');
  p.claves.set(resumen(clave), Date.now() + CLAVE_MS);
  // Tras "#" para que la clave no viaje al pedir la página ni quede en registros
  return `${p.url}#clave=${clave}`;
}

module.exports = { preparar, enlace, cerrar: () => cerrar(), abierto: () => !!panel, reiniciar };
