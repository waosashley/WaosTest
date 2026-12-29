// Login de Jammable por escritorio remoto, publicado en el dominio propio del bot (lib/dominio.js).
// Abre un Chrome real en un Xvnc y publica noVNC en https://jamlogin.<dominio>/
// La dueña inicia sesión ahí; del tráfico capturamos refreshToken + apiKey de Firebase
// (queda en data/jamweb.json, nunca la contraseña) y, con calibrar, todas las llamadas /api.
// Funciona como módulo (lo usa el plugin !jam2) o como comando CLI.
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const { chromium } = require('playwright-core');
const U = require('../utils');
const Dominio = require('../dominio');
const Tokens = require('./tokens');

const MAX_MINUTOS = 40;
const NOVNC = '/usr/share/novnc';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json',
};

let activa = null; // { cerrar, url, capturado, usuario, calibrar }

const mascara = v => typeof v === 'string' && v.length > 14 ? `${v.slice(0, 8)}…${v.slice(-4)}` : v;
const registrar = (calibrar, linea) => { if (calibrar) { try { fs.appendFileSync(path.join(require('../datos').DATA_DIR, 'jamweb-calibracion.jsonl'), JSON.stringify(linea) + '\n'); } catch {} } };

function servirNovnc(baseDir) {
  return (req, res) => {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/' || rel === '') rel = '/vnc.html';
    const archivo = path.normalize(path.join(baseDir, rel));
    if (!archivo.startsWith(baseDir + path.sep) && archivo !== path.join(baseDir, 'vnc.html')) return res.writeHead(403).end();
    fs.readFile(archivo, (e, datos) => {
      if (e) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': MIME[path.extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
      res.end(datos);
    });
  };
}

// Puente WebSocket ↔ socket RFB de Xvnc (lo que hace websockify, sin websockify)
function abrirPuente(ws, rutaSocket) {
  const tcp = net.connect(rutaSocket);
  tcp.on('error', () => { try { ws.close(); } catch {} });
  tcp.on('data', d => { try { ws.send(d); } catch {} });
  ws.on('message', d => { try { tcp.write(Buffer.isBuffer(d) ? d : Buffer.from(d)); } catch {} });
  ws.on('close', () => tcp.destroy());
  ws.on('error', () => tcp.destroy());
}

function puertoLibre() {
  return new Promise((resolver, rechazar) => {
    const srv = net.createServer().on('error', rechazar);
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolver(port)); });
  });
}

function pantallaDe(proceso) {
  return new Promise((resolver, rechazar) => {
    const t = setTimeout(() => rechazar(new Error('Xvnc no arrancó')), 15000);
    let txt = '';
    proceso.stdio[3].on('data', d => { txt += d; if (txt.includes('\n')) { clearTimeout(t); resolver(`:${txt.trim()}`); } });
    proceso.on('exit', () => { clearTimeout(t); rechazar(new Error('Xvnc terminó antes de tiempo')); });
  });
}

const esperaMuerte = p => new Promise(r => p.on('exit', r));

/**
 * Abre la sesión de login/calibración. Devuelve { url, listo, cerrar }.
 * `listo` se resuelve con { token: bool, usuario: bool } cuando haya sesión capturada y la web reconozca la cuenta (o a los MAX_MINUTOS).
 */
async function iniciar({ calibrar = false } = {}) {
  if (activa) return { url: activa.url, listo: activa.listo, cerrar: activa.cerrar, yaAbierta: true };

  const promesa = {};
  const listo = new Promise(r => { promesa.resolver = r; });
  const piezas = [];
  let cerrada = false, publication = null, servidorHttp = null;
  const cerrar = () => {
    if (cerrada) return; cerrada = true;
    for (const p of piezas.reverse()) { try { p.kill('SIGKILL'); } catch {} }
    try { publication?.cerrar(); } catch {}
    if (servidorHttp) servidorHttp.close();
    if (activa?.cerrar === cerrar) activa = null;
  };

  // 1. Xvnc efímero con socket privado
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jamlogin-'));
  const socketRfb = path.join(dir, 'rfb');
  const xauth = path.join(dir, 'xauth');
  const cookie = require('crypto').randomBytes(16).toString('hex');
  execFileSync('xauth', ['-q', '-f', xauth, 'source', '-'], { input: `add :100 . ${cookie}\n`, stdio: ['pipe', 'ignore', 'ignore'] });
  const xvnc = spawn('timeout', [`--kill-after=5`, String(MAX_MINUTOS * 60 + 120), 'Xvnc',
    '-displayfd', '3', '-auth', xauth, '-nolisten', 'tcp', '-geometry', '1366x768', '-depth', '24', '-s', '0',
    '-rfbport', '-1', '-rfbunixpath', socketRfb, '-SecurityTypes', 'None', '-AlwaysShared'],
    { stdio: ['ignore', 'ignore', 'inherit', 'pipe'] });
  piezas.push(xvnc); console.error('[JAMWEB] Xvnc iniciando…');
  xvnc.on('exit', () => { if (!cerrada) promesa.resolver({ token: false, usuario: false, fallo: 'Xvnc se cerró' }); cerrar(); });
  const pantalla = await pantallaDe(xvnc);
  execFileSync('xauth', ['-q', '-f', xauth, 'source', '-'], { input: `add ${pantalla} . ${cookie}\n`, stdio: ['pipe', 'ignore', 'ignore'] });
  const sonda = net.connect(socketRfb);
  await new Promise((resolver, rechazar) => {
    const t = setTimeout(() => rechazar(new Error('Xvnc no acepta conexiones')), 15000);
    sonda.on('connect', () => { clearTimeout(t); sonda.destroy(); resolver(); });
    sonda.on('error', () => {});
    xvnc.on('exit', () => { clearTimeout(t); rechazar(new Error('Xvnc terminó antes de tiempo')); });
  });

  // 2. Chrome persistente (su perfil queda en data/jamweb-perfil para el fallback pesado)
  const perfil = Tokens.PERFIL_DIR;
  fs.mkdirSync(perfil, { recursive: true });
  console.error('[JAMWEB] pantalla', pantalla, '· Chrome…');
  const ctx = await chromium.launchPersistentContext(perfil, {
    headless: false,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--window-size=1360,740'],
    env: { ...process.env, DISPLAY: pantalla, XAUTHORITY: xauth },
  });
  ctx.on('close', () => { if (!cerrada) promesa.resolver({ token: false, usuario: false, cerradoPorUsuario: true }); cerrar(); });
  const page = ctx.pages()[0] || await ctx.newPage();
  console.error('[JAMWEB] Chrome vivo');
  await page.setViewportSize({ width: 1340, height: 740 });

  // 3. Captura de sesión: (a) definitiva, del canje/registro de Firebase (refresh token);
  // (b) provisional, de cualquier cabecera Authorization con un JWT (dura ~1 h).
  // La web refuerza el token cada 10 min, así que dejar el escritorio abierto un rato
  // después del login garantiza la captura del refresh.
  let capturado = false, usuario = false;
  const jwtOk = t => typeof t === 'string' && t.split('.').length === 3 && t.length > 200;
  const registrarSesion = (datos, definitiva) => {
    const previa = Tokens.sesion();
    const fusion = { ...(definitiva ? previa : { refreshToken: previa.refreshToken, apiKey: previa.apiKey }), ...datos };
    Tokens.guardar(fusion);
    if (fusion.refreshToken && fusion.apiKey) { capturado = true; console.error('[JAMWEB] sesión', definitiva ? 'completa (refresh) ✔' : 'provisional (solo idToken)'); }
  };
  page.on('request', req => {
    try {
      const a = req.headers()?.authorization;
      if (!jwtOk(a) || capturado) return;
      const [, carga] = a.split('.').map(x => JSON.parse(Buffer.from(x, 'base64url')));
      registrarSesion({ idToken: a, exp: carga.exp * 1000, uid: carga.user_id }, false);
    } catch {}
  });
  page.on('response', async res => {
    try {
      const url = res.url();
      if (url.includes('securetoken.googleapis.com/v1/token') && res.request().method() === 'POST') {
        const pedido = res.request().postDataJSON() || {};
        const cuerpo = await res.json().catch(() => null);
        if (cuerpo?.refresh_token && cuerpo?.access_token && pedido.grant_type === 'refresh_token') {
          registrarSesion({ apiKey: new URL(url).searchParams.get('key'), refreshToken: cuerpo.refresh_token, idToken: cuerpo.access_token, exp: Date.now() + (Number(cuerpo.expires_in) || 3600) * 1000 }, true);
          registrar(calibrar, { ts: Date.now(), tipo: 'evento', detalle: 'token-capturado' });
        }
      }
      if (url.includes('identitytoolkit.googleapis.com/v1/accounts:') && res.request().method() === 'POST') {
        const cuerpo = await res.json().catch(() => null);
        if (cuerpo?.refreshToken && cuerpo?.idToken) {
          registrarSesion({ apiKey: new URL(url).searchParams.get('key'), refreshToken: cuerpo.refreshToken, idToken: cuerpo.idToken, exp: Date.now() + (Number(cuerpo.expiresIn) || 3600) * 1000 }, true);
          registrar(calibrar, { ts: Date.now(), tipo: 'evento', detalle: 'token-capturado-signin' });
        }
      }
      if (url.includes('jammable.com/api/') && url.includes('/api/user') && res.status() === 200) usuario = true;
      if (calibrar && url.includes('/api/')) {
        const req = res.request();
        const cuerpo = ['POST', 'PUT', 'PATCH'].includes(req.method()) ? req.postData() : null;
        const texto = cuerpo ?? await res.text().catch(() => '');
        registrar(true, { ts: Date.now(), metodo: req.method(), url, estado: res.status(), solicitud: cuerpo?.slice(0, 6000), respuesta: res.status() < 500 ? texto.slice(0, 6000) : undefined, auth: mascara(req.headers()?.authorization) });
      }
    } catch {}
  });

  console.error('[JAMWEB] abriendo jammable.com…');
  await page.goto('https://www.jammable.com/', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => console.error('[JAMWEB-login] cargando página:', e.message));

  // 4. Publicar noVNC: dominio propio si está disponible, si no túnel cloudflared
  console.error('[JAMWEB] página cargada (o timeout)');
  const atenderVnc = servirNovnc(NOVNC);
  if (Dominio.activo()) {
    const alSubir = (req, conexion, cabeza) => {
      const wsServ = new WebSocketServer({ noServer: true, perMessageDeflate: false });
      wsServ.handleUpgrade(req, conexion, cabeza, ws => abrirPuente(ws, socketRfb));
    };
    publication = Dominio.servir('jamlogin', atenderVnc, alSubir);
  } else {
    servidorHttp = http.createServer(atenderVnc);
    servidorHttp.on('upgrade', (req, conexion, cabeza) => {
      const wsServ = new WebSocketServer({ noServer: true, perMessageDeflate: false });
      wsServ.handleUpgrade(req, conexion, cabeza, ws => abrirPuente(ws, socketRfb));
    });
    const puerto = await puertoLibre();
    await new Promise((r, j) => { servidorHttp.once('error', j); servidorHttp.listen(puerto, '127.0.0.1', r); });
    const { abrirTunel } = require('../tunel');
    publication = await abrirTunel(servidorHttp.address().port, '/vnc.html');
    publication.proceso?.on('exit', () => cerrar());
  }

  console.error('[JAMWEB] publicado en', publication.url, '| dominio:', Dominio.activo());
  activa = { url: publication.url, listo, cerrar, calibrar };
  const relojFin = setTimeout(() => promesa.resolver({ token: capturado, usuario, tarde: true }), MAX_MINUTOS * 60 * 1000);
  relojFin.unref?.();
  const vigia = setInterval(() => { if (cerrada || capturado) { clearInterval(vigia); clearTimeout(relojFin); promesa.resolver({ token: capturado, usuario }); } }, 2000);

  return { url: `${publication.url}#autoconnect=true&reconnect=true&resize=scale&path=websockify`, listo, cerrar };
}

module.exports = { iniciar };

// CLI: node lib/jamweb/login.js
if (require.main === module) {
  iniciar({ calibrar: !process.argv.includes('--sin-calibrar') }).then(s => {
    console.log(`🖥️  Abre: ${s.url}\n   Inicia sesión en Jammable. Esto se cierra solo cuando capture la sesión o a los ${MAX_MINUTOS} min.`);
    s.listo.then(r => { console.log('Resultado:', JSON.stringify(r)); s.cerrar(); process.exit(0); });
  }).catch(e => { console.error('[ERROR]', e.message); process.exit(1); });
}
