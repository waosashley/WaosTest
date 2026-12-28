const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { WebSocketServer } = require('ws');
const Caras = require('./caras');
const Dominio = require('./dominio');
const Tunel = require('./tunel');

// Sitio web privado del bot: en su subdominio fijo (lib/dominio.js) o, si no hay, en 127.0.0.1 ← túnel HTTPS de cloudflared.
// El enlace lleva una clave de un solo uso, que se cambia por una cookie de sesión.
// Cada sitio tiene su servidor, su dirección y sus sesiones: una sesión de uno no sirve en otro.
const INACTIVIDAD_MS = 30 * 60 * 1000;
const CLAVE_MS = 10 * 60 * 1000;
const MAX_INTENTOS = 5;
const MAX_CUERPO = 2 * 1024 * 1024;
const MAX_VIVO = 4; // conexiones en vivo a la vez
const REVISAR_VIVO_MS = 5000;

class ErrorSitio extends Error {} // su mensaje sí se le enseña a quien usa la página

const resumen = clave => createHash('sha256').update(String(clave)).digest('hex');

function json(res, codigo, datos) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(datos));
}

async function leerCuerpo(req, max = MAX_CUERPO, aviso = 'Son demasiados cambios a la vez.') {
  // Se rechaza antes de leerlo: cortar a medias dejaría a la página sin la respuesta
  if (Number(req.headers['content-length']) > max) throw new ErrorSitio(aviso);
  const partes = [];
  let total = 0;
  for await (const parte of req) {
    total += parte.length;
    if (total > max) throw new ErrorSitio(aviso);
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

async function leerJson(req, max) {
  const datos = await leerCuerpo(req, max);
  let valor;
  try { valor = JSON.parse(datos.toString('utf8')); } catch { throw new ErrorSitio('La petición no es válida.'); }
  return valor && typeof valor === 'object' ? valor : {};
}

// Página con el editor de stickers incluido; los dos sitios lo comparten
const CARPETA = path.join(__dirname, '..', 'panel');
const leerPagina = archivo => {
  const leer = f => fs.readFileSync(path.join(CARPETA, f), 'utf8');
  const modulo = f => fs.readFileSync(require.resolve(f), 'utf8').replace(/^\/\/# sourceMappingURL=.*$/m, '');
  return leer(archivo).replace('/*XTERM_CSS*/', () => modulo('@xterm/xterm/css/xterm.css')).replace('/*XTERM_JS*/', () => `${modulo('@xterm/xterm/lib/xterm.js')}\n${modulo('@xterm/addon-fit/lib/addon-fit.js')}`).replace('/*VIDEO_JS*/', () => `${leer('video-modelo.js')}\n${leer('video-subs.js')}\n${leer('video.js')}`).replace('/*EDITOR_CSS*/', () => leer('editor.css')).replace('/*EDITOR_JS*/', () => `${leer('globos.js')}\n${leer('editor.js')}`);
};

// atender({ req, res, pathname, searchParams, quien, sesion }): solo se llama con una sesión válida. `sesion.datos` es libre para cada sitio.
// pendiente(sesion): sesiones que todavía no dan acceso a nada. Con esta opción, los enlaces y las sesiones de una persona
// conviven (hasta MAX_INTENTOS) hasta que el sitio llama a dejarSolo(sesion) con la buena.
// anotar(paso, { quien, cliente }): para saber en qué se queda cada intento.
// enVivo(ws, { quien, usar }): acepta WebSockets en /vivo, solo con sesión. usar() cuenta como actividad; al terminar la sesión se cortan.
// vale(quien): si deja de cumplirse, la sesión termina. fuentesGoogle: la página pide letras a Google.
function crearSitio({ etiqueta, subdominio, cookie, pagina, atender, vale = () => true, alCerrar = () => {}, fuentesGoogle = false, maxSesiones = Infinity, duracionMs = Infinity, pendiente = null, anotar = () => {}, enVivo = null }) {
  let actual = null; // { servidor, tunel, url, claves, sesiones, reloj, lista }

  function caducar(p, ahora = Date.now()) {
    for (const [k, c] of p.claves) if (c.hasta <= ahora) p.claves.delete(k);
    for (const [k, s] of p.sesiones) if (ahora - s.ultimo > INACTIVIDAD_MS || ahora - s.inicio > duracionMs) p.sesiones.delete(k);
    if (p.url && !p.claves.size && !p.sesiones.size) cerrar(p);
  }

  function cerrar(p = actual) {
    if (!p) return false;
    clearInterval(p.reloj);
    p.claves.clear();
    p.sesiones.clear();
    alCerrar();
    for (const ws of p.vivos || []) ws.close(4001);
    p.tunel?.cerrar();
    p.servidor?.close();
    p.servidor?.closeAllConnections();
    if (actual === p) actual = null;
    return true;
  }

  function cabeceras(res, nonce = '', host = '') {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Content-Security-Policy', [
      "default-src 'none'", `script-src 'nonce-${nonce}'`, `style-src 'unsafe-inline'${fuentesGoogle ? ' https://fonts.googleapis.com' : ''}`,
      ...(fuentesGoogle ? ['font-src https://fonts.gstatic.com'] : []), "img-src 'self' blob:", "media-src 'self'", `connect-src 'self'${enVivo && /^[\w.-]+(:\d+)?$/.test(host) ? ` wss://${host}` : ''}`, // Safari antiguo no cuenta wss como 'self'
      "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
    ].join('; '));
  }

  // Quita las sesiones y los enlaces sin usar de alguien
  function echar(quien, p = actual) {
    if (!p) return false;
    let habia = false;
    for (const mapa of [p.claves, p.sesiones]) for (const [k, x] of mapa) if (x.quien === quien) { mapa.delete(k); habia = true; }
    return habia;
  }

  function entrar(p, req, res, clave) {
    const k = resumen(clave);
    const c = p.claves.get(k);
    const cliente = String(req.headers['user-agent'] || '').slice(0, 300);
    if (!(c?.hasta > Date.now())) {
      anotar('abrió un enlace que ya no sirve', { cliente });
      return json(res, 401, { error: 'Este enlace ya se usó o caducó.' });
    }
    if (pendiente) {
      const suyas = [...p.sesiones].filter(([, s]) => s.quien === c.quien && pendiente(s));
      for (const [vieja] of suyas.slice(0, Math.max(0, suyas.length - MAX_INTENTOS + 1))) p.sesiones.delete(vieja);
    } else {
      p.claves.delete(k);
      if (c.quien !== null) echar(c.quien, p); // una sola sesión por persona
    }
    if (p.sesiones.size >= maxSesiones) return json(res, 503, { error: 'Hay mucha gente ahora mismo. Pide otro enlace en unos minutos.' });
    const sesion = randomBytes(32).toString('hex');
    p.sesiones.set(resumen(sesion), { ultimo: Date.now(), inicio: Date.now(), quien: c.quien, cliente, datos: {} });
    anotar('abrió el enlace', { quien: c.quien, cliente });
    res.setHeader('Set-Cookie', `${cookie}=${sesion}; Path=/; HttpOnly; Secure; SameSite=Strict`);
    json(res, 200, { ok: true });
  }

  // Las consultas automáticas de la página no cuentan como uso
  function sesionDe(p, req) {
    const galleta = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${cookie}=`));
    const k = galleta && resumen(galleta.slice(cookie.length + 1));
    const s = k && p.sesiones.get(k);
    const ahora = Date.now();
    if (!s || ahora - s.ultimo > INACTIVIDAD_MS || ahora - s.inicio > duracionMs || !vale(s.quien)) return null;
    if (!req.headers['x-auto']) s.ultimo = ahora;
    return s;
  }

  async function responder(p, req, res) {
    const { pathname, searchParams } = new URL(req.url, 'http://sitio');
    if (req.method === 'GET' && pathname === '/') {
      anotar('cargó la página', { cliente: String(req.headers['user-agent'] || '').slice(0, 300) });
      const nonce = randomBytes(16).toString('base64');
      cabeceras(res, nonce, req.headers.host);
      const html = leerPagina(pagina).replace('<html lang="es">', '<html lang="es" data-vivo>').replace('<script>', `<script nonce="${nonce}">`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }
    cabeceras(res);
    if (req.method === 'GET' && pathname === '/logo') {
      // Los stickers creados solo se le enseñan a quien ya entró
      const s = sesionDe(p, req);
      const cara = await Caras.alAzar(!!s && !pendiente?.(s));
      if (!cara) return json(res, 404, { error: 'No existe.' });
      res.writeHead(200, { 'Content-Type': 'image/webp' });
      return res.end(cara);
    }
    // Otra página no puede mandar esta cabecera sin permiso, así que no puede actuar con la sesión abierta
    if (req.method === 'POST' && req.headers['x-panel'] !== '1') return json(res, 403, { error: 'Petición no permitida.' });
    if (req.method === 'POST' && pathname === '/api/entrar') return entrar(p, req, res, (await leerJson(req, 1024)).clave);
    const sesion = sesionDe(p, req);
    if (!sesion) anotar(req.headers.cookie?.includes(`${cookie}=`) ? 'volvió con la sesión cerrada' : 'llegó sin sesión (el navegador no guardó la cookie, o abrió la página sin enlace)', { cliente: String(req.headers['user-agent'] || '').slice(0, 300) });
    if (!sesion) return json(res, 401, { error: 'La sesión terminó.' });
    await atender({ req, res, pathname, searchParams, quien: sesion.quien, sesion });
    if (!res.headersSent) json(res, 404, { error: 'No existe.' });
  }

  const wss = enVivo && new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false });
  function subir(p, req, conexion, cabeza) {
    const no = codigo => conexion.end(`HTTP/1.1 ${codigo} X\r\nConnection: close\r\n\r\n`);
    conexion.on('error', () => conexion.destroy());
    let origen = '';
    try { origen = new URL(req.headers.origin).host; } catch {}
    // Otra página no puede conectarse con la sesión abierta
    if (req.url !== '/vivo' || !origen || origen !== req.headers.host) return no(403);
    const s = sesionDe(p, req);
    if (!s || pendiente?.(s)) return no(401);
    p.vivos ||= new Set();
    if (p.vivos.size >= MAX_VIVO) return no(503);
    wss.handleUpgrade(req, conexion, cabeza, ws => {
      p.vivos.add(ws);
      let responde = true, vueltas = 0;
      const reloj = setInterval(() => {
        const ahora = Date.now();
        if (![...p.sesiones.values()].includes(s) || ahora - s.ultimo > INACTIVIDAD_MS || ahora - s.inicio > duracionMs || !vale(s.quien)) return ws.close(4001);
        if (++vueltas % 6) return;
        if (!responde) return ws.terminate();
        responde = false;
        ws.ping();
      }, REVISAR_VIVO_MS);
      ws.on('pong', () => { responde = true; });
      ws.on('error', () => {});
      ws.on('close', () => { clearInterval(reloj); p.vivos.delete(ws); });
      enVivo(ws, { quien: s.quien, usar: () => { s.ultimo = Date.now(); } });
    });
  }

  async function abrir(p) {
    const alSubir = enVivo && ((req, conexion, cabeza) => subir(p, req, conexion, cabeza));
    const recibir = (req, res) => {
      responder(p, req, res).catch(e => {
        const conocido = e instanceof ErrorSitio;
        if (!conocido) console.error(`[${etiqueta}]`, e);
        if (res.headersSent) return res.destroy();
        json(res, conocido ? 400 : 500, { error: conocido ? e.message : 'Algo falló en el bot. Prueba otra vez.' });
      });
    };
    p.reloj = setInterval(() => caducar(p), 60 * 1000);
    p.reloj.unref();
    if (Dominio.activo()) {
      p.tunel = Dominio.servir(subdominio, recibir, alSubir);
      p.fijo = true;
      p.url = p.tunel.url;
      return;
    }
    p.servidor = http.createServer(recibir);
    if (alSubir) p.servidor.on('upgrade', alSubir);
    await new Promise((resolver, rechazar) => p.servidor.once('error', rechazar).listen(0, '127.0.0.1', resolver));
    const tunel = await Tunel.abrirTunel(p.servidor.address().port, '/');
    p.tunel = tunel;
    if (actual !== p) { tunel.cerrar(); throw new Error('se cerró antes de estar listo'); }
    tunel.proceso.on('exit', () => cerrar(p));
    p.url = tunel.url;
  }

  // Abre el sitio si hace falta y devuelve un enlace nuevo, que sirve una sola vez.
  // Con `quien`, deja sin efecto el enlace anterior de esa persona (con `pendiente`, solo los más viejos).
  async function enlace(quien = null) {
    if (actual?.fijo && (!Dominio.activo() || actual.url !== Dominio.direccion(subdominio))) cerrar(); // se quitó o cambió el dominio: esa dirección ya no responde
    if (!actual) {
      const nuevo = { claves: new Map(), sesiones: new Map() };
      actual = nuevo;
      nuevo.lista = abrir(nuevo).catch(e => { cerrar(nuevo); throw e; });
    }
    const p = actual;
    await p.lista;
    if (actual !== p) throw new Error('se cerró antes de estar listo');
    if (quien !== null) {
      const suyas = [...p.claves].filter(([, c]) => c.quien === quien).map(([k]) => k);
      for (const k of pendiente ? suyas.slice(0, Math.max(0, suyas.length - MAX_INTENTOS + 1)) : suyas) p.claves.delete(k);
    }
    const clave = randomBytes(24).toString('hex');
    p.claves.set(resumen(clave), { hasta: Date.now() + CLAVE_MS, quien });
    // Tras "#" para que la clave no viaje al pedir la página ni quede en registros
    return `${p.url}#clave=${clave}`;
  }

  const sesiones = quien => [...(actual?.sesiones.values() || [])].filter(s => s.quien === quien);

  const quitar = sesion => { for (const [k, s] of actual?.sesiones || []) if (s === sesion) actual.sesiones.delete(k); };
  // Esta es la buena: se cierran los demás enlaces y sesiones de esa persona
  function dejarSolo(sesion) {
    for (const [k, c] of actual?.claves || []) if (c.quien === sesion.quien) actual.claves.delete(k);
    for (const s of sesiones(sesion.quien)) if (s !== sesion) quitar(s);
  }

  return { enlace, echar, quitar, dejarSolo, sesiones, cerrar: () => cerrar(), abierto: () => !!actual, rapido: () => !!actual || Dominio.activo() };
}

module.exports = { crearSitio, ErrorSitio, json, leerCuerpo, leerJson };
