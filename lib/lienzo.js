const http = require('node:http');
const path = require('node:path');
const { fork } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const U = require('./utils');
const Dominio = require('./dominio');
const Perfiles = require('./scustom-perfiles');

// Lienzo comunitario: abre su proceso (lib/lienzo-servidor.js) y lo publica en su subdominio.
// El bot solo hace de puente y reparte los enlaces: no dibuja nada.
const PERSONAS = 'lienzoPersonas.json'; // id al azar -> números y LID. La página solo conoce el id.
const CARPETA = path.join(U.DATA_DIR, 'lienzo'), ENCHUFE = path.join(U.TMP_DIR, 'lienzo.sock');
let hijo = null, publicado = null, abriendo = null, fallos = 0, fin = false;
const esperan = new Map();

function abrir() {
  return abriendo ||= new Promise((bien, mal) => {
    const p = hijo = fork(path.join(__dirname, 'lienzo-servidor.js'), [CARPETA, ENCHUFE], { execArgv: ['--max-old-space-size=1024', '--disable-warning=ExperimentalWarning'], env: { PATH: process.env.PATH, HOME: process.env.HOME, TZ: process.env.TZ } }); // sin las claves del bot
    const desde = Date.now();
    p.on('message', m => { if (m.listo) { repasar(); bien(); } else { esperan.get(m.r)?.(m); esperan.delete(m.r); } });
    p.on('error', mal);
    p.on('exit', () => {
      mal(new Error('el lienzo se cerró')); if (hijo === p) hijo = abriendo = null; if (fin) return;
      fallos = Date.now() - desde > 60e3 ? 0 : fallos + 1; console.error('[LIENZO] se cerró; lo vuelvo a abrir');
      setTimeout(() => { if (!fin && publicado) abrir().catch(() => {}); }, Math.min(60e3, 1000 * 2 ** fallos)).unref();
    });
  });
}
const preguntar = x => new Promise((bien, mal) => { const r = randomBytes(6).toString('hex'), t = setTimeout(() => { esperan.delete(r); mal(new Error('el lienzo no contestó')); }, 8000); esperan.set(r, m => { clearTimeout(t); bien(m); }); hijo.send({ r, ...x }); });

const destino = req => ({ socketPath: ENCHUFE, method: req.method, path: req.url, headers: req.headers });
function pasar(req, res) {
  const q = http.request(destino(req), r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on('error', () => res.destroy()); });
  q.on('error', () => { if (res.headersSent) return res.destroy(); res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5' }); res.end('El lienzo se está abriendo. Recarga en unos segundos.'); });
  res.on('close', () => q.destroy()); req.pipe(q);
}
function pasarEnVivo(req, conexion, cabeza) {
  const q = http.request(destino(req));
  q.on('upgrade', (r, otra, primera) => {
    conexion.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    if (primera.length) conexion.write(primera); if (cabeza.length) otra.write(cabeza);
    conexion.setTimeout(0); conexion.setNoDelay(true); otra.pipe(conexion).pipe(otra);
    for (const [a, b] of [[conexion, otra], [otra, conexion]]) { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); }
  });
  q.on('response', r => { conexion.end(`HTTP/1.1 ${r.statusCode} X\r\nConnection: close\r\n\r\n`); r.resume(); });
  q.on('error', () => conexion.destroy()); q.end();
}

// Lo enciende el bot al arrancar: la dirección es fija, así que quien ya entró puede volver cuando quiera
async function iniciar() {
  if (!Dominio.activo()) return false;
  const url = Dominio.direccion('lienzo'); if (publicado?.url !== url) { publicado?.cerrar(); publicado = Dominio.servir('lienzo', pasar, pasarEnVivo); }
  await abrir(); return true;
}
const staffDe = () => Object.entries(U.loadJSON(PERSONAS, {})).filter(([, p]) => U.isBotOwner(...p.ids)).map(([id]) => id);
const repasar = () => { if (hijo?.connected) hijo.send({ staff: staffDe() }); };
setInterval(repasar, 10 * 60e3).unref();

async function identificar(jids, ...socks) {
  const ids = await Perfiles.identidades(jids, ...socks); if (!ids.length) return null;
  const personas = U.loadJSON(PERSONAS, {}), [id = randomBytes(8).toString('hex')] = Object.keys(personas).filter(k => personas[k].ids.some(j => ids.includes(j)));
  personas[id] = { ids: [...new Set([...(personas[id]?.ids || []), ...ids])] }; U.saveJSON(PERSONAS, personas); return { id, ids: personas[id].ids };
}
async function enlace({ id, ids }, nombre) {
  if (!await iniciar()) return null; const r = await preguntar({ invitar: { u: id, nombre, staff: U.isBotOwner(...ids) } });
  return { url: `${publicado.url}#clave=${r.clave}`, vetado: r.no };
}
function cerrar() { fin = true; publicado?.cerrar(); publicado = null; hijo?.kill(); }

module.exports = { iniciar, identificar, enlace, cerrar };
