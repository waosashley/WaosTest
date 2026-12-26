const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomBytes, createHash } = require('node:crypto');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { WebSocketServer } = require('ws');
const M = require('../panel/lienzo-motor');

// Lienzo comunitario. Corre en su propio proceso (lo abre lib/lienzo.js) para que mucha gente dibujando no frene el bot.
// Solo escucha en un socket del disco; a internet sale a través del bot, en su subdominio.
// El servidor manda: ordena los trazos, los dibuja con el mismo motor que la página y guarda cada cuadro como PNG.
const { CUADRO, LADO, LINEA, CAPAS } = M;
const motor = M.crear(createCanvas);
const SESION_MS = 60 * 24 * 3600e3;
const GALLETA = '__Host-lienzo';
const LIBRE_MINIMO = 1e9;
const HORA = 3600e3;
const TOPE = { cuadros: 260, acciones: 60, porPersona: 60, conectados: 150, pestanas: 3, zona: 2048, zonas: 2, mensaje: 9e6, imagen: 8e6, pixeles: 60e6 };
const NIVELES = Math.log2(LINEA); // miniaturas: el último nivel es el lienzo entero en un cuadro

const resumen = x => createHash('sha256').update(String(x)).digest('hex');
const leer = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const escribir = (f, x) => { fs.writeFileSync(`${f}.tmp`, typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)); fs.renameSync(`${f}.tmp`, f); };
const tipoImagen = b => (b.length > 32 && b.readUInt32BE(0) === 0x89504e47 ? 'png' : b.length > 32 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '');
// Medidas que dice el propio archivo, para no abrir uno que ocupe muchísimo una vez descomprimido
function medidasDe(b, tipo) {
  if (tipo === 'png') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  const t = b.toString('latin1', 12, 16);
  if (t === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (t === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  return t === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : [Infinity, Infinity];
}

function crear(carpeta, { ahora = Date.now, guardarCada = 5000 } = {}) {
  const D = n => path.join(carpeta, n), CUADROS = D('cuadros'), HISTORIA = D('historia'), MINIS = D('minis');
  for (const d of [CUADROS, HISTORIA, MINIS]) fs.mkdirSync(d, { recursive: true });
  const archivo = k => path.join(CUADROS, `${k.replaceAll('/', '_')}.png`), historia = k => path.join(HISTORIA, k.replaceAll('/', '_'));
  const estado = leer(D('estado.json'), {}), sesiones = leer(D('sesiones.json'), {}), gente = leer(D('gente.json'), {}), zonas = leer(D('zonas.json'), []);
  let n = (estado.n || 0) + (estado.limpio ? 0 : 1000); // tras un corte, los números nuevos no repiten los que se perdieron
  const ver = new Map(Object.entries(estado.ver || {}));
  for (const f of fs.readdirSync(CUADROS)) { const k = f.replace('.png', '').replaceAll('_', '/'); if (f.endsWith('.png') && (!estado.limpio || !ver.has(k))) ver.set(k, n); }
  let pausa = !!estado.pausa, sinEspacio = false;
  escribir(D('estado.json'), { n, ver: Object.fromEntries(ver), pausa, limpio: false });

  /* ---- Cuadros en memoria: el dibujo de ahora, el de antes de las últimas acciones y esas acciones ---- */
  const cuadros = new Map(), sucios = new Set(), minis = new Set(), acciones = new Map(); // id -> { o, u, imgs, ks, no }
  const vacio = () => createCanvas(CUADRO, CUADRO).getContext('2d');
  const copia = c => { const x = vacio(); x.drawImage(c.canvas, 0, 0); return x; };
  async function traer(k) {
    let q = cuadros.get(k); if (q) { cuadros.delete(k); cuadros.set(k, q); return q; }
    const x = vacio(); if (ver.has(k) && fs.existsSync(archivo(k))) x.drawImage(await loadImage(await fs.promises.readFile(archivo(k))), 0, 0);
    if ((q = cuadros.get(k))) return q; q = { x, base: null, ids: [], png: null }; cuadros.set(k, q); return q;
  }
  // fija: ya no se puede deshacer, porque en algún cuadro quedó mezclada con lo de debajo
  let pixeles = 0;
  function desligar(k, id) { const a = acciones.get(id); if (!a) return; a.fija = true; a.ks = a.ks.filter(y => y !== k); if (!a.ks.length) { acciones.delete(id); pixeles -= a.peso; } }
  const soltar = (k, q) => { for (const id of q.ids) desligar(k, id); cuadros.delete(k); };
  // Las acciones más viejas de un cuadro pasan a ser parte del fondo
  function hornear(k, hasta) { const q = cuadros.get(k); while (q?.ids.length && (hasta ? q.ids[0] <= hasta : q.ids.length > TOPE.acciones)) { const id = q.ids.shift(), a = acciones.get(id); if (a && !a.no) motor.aplicar(a.o, () => q.base, a.imgs, { solo: k }); desligar(k, id); } }
  function aligerar() { if (cuadros.size <= TOPE.cuadros) return; for (const [k, q] of cuadros) { if (cuadros.size <= TOPE.cuadros) break; if (!sucios.has(k)) soltar(k, q); } }
  const marcar = k => { ver.set(k, n); sucios.add(k); let [, x, y] = M.partirClave(k); for (let l = 1; l <= NIVELES; l++) { x >>= 1; y >>= 1; minis.add(`${l}/${x}/${y}`); } nuevos.add(k); };
  const nuevos = new Set(); // cuadros cambiados que aún no saben quienes están mirando a otro lado
  function rehacer(k, q) {
    q.x = q.base ? copia(q.base) : vacio(); q.png = null;
    for (const id of q.ids) { const a = acciones.get(id); if (a && !a.no) motor.aplicar(a.o, () => q.x, a.imgs, { solo: k }); }
    marcar(k);
  }

  // Todo lo que cambia el dibujo pasa por aquí, de uno en uno
  let turno = Promise.resolve(), espera = 0;
  const enFila = f => { espera++; const r = turno.then(f); turno = r.catch(() => {}).finally(() => { espera--; }); return r; };

  async function hacer(u, o, imgs) {
    const trazo = o.h === 'trazo' ? motor.trazoDe(o) : null, ks = trazo ? [...trazo.hojas.keys()] : motor.tocados(o); if (!ks.length) return null;
    const ex = zonas.filter(z => z.u !== u && !z.abierta).map(z => [z.x, z.y, z.w, z.h]); if (ex.length) o.ex = ex;
    const qs = new Map(); for (const k of ks) qs.set(k, await traer(k));
    const id = ++n, a = { o, u, imgs, ks: [...ks], peso: o.partes?.reduce((s, p) => s + p.w * p.h, 0) || 0 };
    for (const [, q] of qs) { q.base ||= copia(q.x); q.png = null; }
    motor.aplicar(o, k => qs.get(k)?.x, imgs, { trazo });
    acciones.set(id, a); pixeles += a.peso;
    const av = versiones(ks); // cómo iba cada cuadro: así la página sabe si se perdió algo
    for (const [k, q] of qs) {
      q.ids.push(id); marcar(k);
      hornear(k);
    }
    while (pixeles > TOPE.pixeles) { const v = [...acciones].find(([, b]) => b.peso); if (!v) break; for (const k of [...v[1].ks]) hornear(k, v[0]); }
    apuntar(u, ks); aligerar();
    return { id, ks, av };
  }
  // Deshacer o rehacer lo último de una persona. Se rehacen los cuadros sin esa acción: lo que pintaron otros encima se queda.
  function deshacer(u, otraVez) {
    const suyas = [...acciones].filter(([, a]) => a.u === u && !a.fija).slice(-TOPE.porPersona), a = otraVez ? suyas.find(([, x]) => x.no && x.no === Math.max(...suyas.map(([, y]) => y.no || 0))) : suyas.findLast(([, x]) => !x.no);
    if (!a) return null; const [, x] = a; x.no = otraVez ? 0 : ++n;
    n++; for (const k of x.ks) { const q = cuadros.get(k); if (q) rehacer(k, q); } return x.ks;
  }
  const olvidarRehacer = u => { for (const a of acciones.values()) if (a.u === u && a.no) a.fija = true; };
  function deshacerTodo(u) { // moderación: quita todo lo reciente de alguien
    const ks = new Set(); for (const [, a] of acciones) if (a.u === u && !a.no) { a.no = ++n; a.fija = true; for (const k of a.ks) ks.add(k); } n++;
    for (const k of ks) { const q = cuadros.get(k); if (q) rehacer(k, q); } return [...ks];
  }

  /* ---- Quién pintó dónde (solo para la moderación) ---- */
  let apuntes = [];
  const apuntar = (u, ks) => { const t = Math.round(ahora() / 60000), c = [...new Set(ks.map(k => k.slice(k.indexOf('/') + 1)))].join(' '), v = apuntes.at(-1); if (v && v[1] === u && v[2] === c && v[0] === t) return; apuntes.push([t, u, c]); };
  function quienes(x, y) {
    const c = `${Math.floor(x / CUADRO)}/${Math.floor(y / CUADRO)}`, r = new Map(); let filas = apuntes;
    for (const f of ['registro.txt', 'registro-1.txt']) { try { filas = filas.concat(fs.readFileSync(D(f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))); } catch {} }
    for (const [t, u, l] of filas) if (l.split(' ').includes(c)) r.set(u, Math.max(r.get(u) || 0, t)); return [...r].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([u, t]) => ({ u, n: gente[u]?.n || 'Alguien', t: t * 60000, no: !!gente[u]?.no }));
  }

  /* ---- Disco. Antes de pisar un cuadro se guarda cómo estaba, una vez por hora: es la máquina del tiempo. ---- */
  function archivar(k) {
    const f = archivo(k), d = historia(k), hay = fs.existsSync(d) ? fs.readdirSync(d).map(x => parseInt(x)).filter(Number.isFinite).sort((a, b) => a - b) : [];
    if (!fs.existsSync(f)) { if (!hay.length) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '0.png'), ''); } return; } // 0: vacío desde siempre
    const m = Math.floor(fs.statSync(f).mtimeMs); if (hay.length && m - hay.at(-1) < HORA) return;
    fs.mkdirSync(d, { recursive: true }); fs.linkSync(f, path.join(d, `${m}.png`)); hay.push(m);
    // Se aclara: dos días hora a hora, dos semanas día a día, y después una por mes
    let v = null; for (const t of hay.slice(0, -1).reverse()) { const edad = ahora() - t, paso = edad < 48 * HORA ? 0 : edad < 15 * 24 * HORA ? 24 * HORA : 30 * 24 * HORA; if (t && v !== null && v - t < paso) fs.rmSync(path.join(d, `${t}.png`), { force: true }); else v = t; }
  }
  let guardando = null;
  function guardar() {
    return guardando ||= (async () => {
      try {
        const { bavail, bsize } = fs.statfsSync(carpeta); sinEspacio = bavail * bsize < LIBRE_MINIMO; if (sinEspacio) return;
        for (const k of [...sucios]) { const q = cuadros.get(k), v = ver.get(k); if (!q) { sucios.delete(k); continue; } const png = await pngDe(k); archivar(k); escribir(archivo(k), png); if (ver.get(k) === v) sucios.delete(k); } // si alguien pintó mientras tanto, sigue pendiente
        aligerar();
        guardarEstado(false);
      } catch (e) { console.error('[LIENZO] guardar', e.message); } finally { guardando = null; }
    })();
  }
  let huella = '';
  function guardarEstado(limpio) {
    if (apuntes.length) { fs.appendFileSync(D('registro.txt'), `${apuntes.map(a => JSON.stringify(a)).join('\n')}\n`); apuntes = []; if (fs.statSync(D('registro.txt')).size > 20e6) fs.renameSync(D('registro.txt'), D('registro-1.txt')); }
    const h = `${n}|${pausa}|${limpio}`; if (h !== huella) { huella = h; escribir(D('estado.json'), { n, ver: Object.fromEntries(ver), pausa, limpio }); }
  }
  // Al apagar no hay tiempo para esperas
  function cerrar() { clearInterval(reloj); clearInterval(rapido); for (const k of sucios) { const q = cuadros.get(k); if (!q) continue; try { const png = q.x.canvas.encodeSync('png'); archivar(k); escribir(archivo(k), png); } catch (e) { console.error('[LIENZO]', e.message); } } sucios.clear(); for (const k of minis) fs.rmSync(path.join(MINIS, `${k.replaceAll('/', '_')}.png`), { force: true }); guardarEstado(true); wss.close(); for (const c of wss.clients) c.terminate(); servidor.close(); servidor.closeAllConnections(); }

  // Vuelve a dejar una zona como estaba en un momento anterior
  async function restaurar(r, hasta) {
    await guardar(); const x0 = r.x, y0 = r.y, ks = [];
    for (let c = 0; c < CAPAS.length; c++) for (let j = Math.floor(y0 / CUADRO); j * CUADRO < y0 + r.h && j < LINEA; j++) for (let i = Math.floor(x0 / CUADRO); i * CUADRO < x0 + r.w && i < LINEA; i++) {
      const k = M.clave(c, i, j); if (!ver.has(k)) continue; if (fs.existsSync(archivo(k)) && fs.statSync(archivo(k)).mtimeMs <= hasta && !sucios.has(k)) continue;
      const d = historia(k), l = (fs.existsSync(d) ? fs.readdirSync(d) : []).map(x => parseInt(x)).filter(t => Number.isFinite(t) && t <= hasta).sort((a, b) => b - a); if (!l.length) continue;
      const b = fs.readFileSync(path.join(d, `${l[0]}.png`)), q = await traer(k), v = vacio(); if (b.length) v.drawImage(await loadImage(b), 0, 0);
      const X = Math.max(0, x0 - i * CUADRO), Y = Math.max(0, y0 - j * CUADRO), W = Math.min(CUADRO, x0 + r.w - i * CUADRO) - X, H = Math.min(CUADRO, y0 + r.h - j * CUADRO) - Y;
      q.x.clearRect(X, Y, W, H); q.x.drawImage(v.canvas, X, Y, W, H, X, Y, W, H); for (const id of q.ids) desligar(k, id); q.base = null; q.ids = []; q.png = null; ks.push(k);
    }
    n++; ks.forEach(marcar); return ks;
  }

  async function pngDe(k) { const q = await traer(k); if (!q.png) { const v = ver.get(k), b = await q.x.canvas.encode('png'); if (ver.get(k) === v) q.png = b; return b; } return q.png; }
  // Miniaturas: todas las capas juntas, cada nivel a la mitad del anterior
  const hechas = new Map(); let filaMinis = Promise.resolve();
  const mini = (l, x, y) => { const r = filaMinis.then(() => hacerMini(l, x, y)); filaMinis = r.catch(() => {}); return r; };
  async function hacerMini(l, x, y) {
    const k = `${l}/${x}/${y}`, f = path.join(MINIS, `${k.replaceAll('/', '_')}.png`); if (!minis.has(k)) { if (hechas.has(k)) return hechas.get(k); if (fs.existsSync(f)) { const b = fs.readFileSync(f); hechas.set(k, b); return b; } }
    minis.delete(k); const c = vacio(), m = CUADRO / 2; c.imageSmoothingQuality = 'high'; let algo = false;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      if (l > 1) { const b = await hacerMini(l - 1, x * 2 + i, y * 2 + j); if (b.length) { c.drawImage(await loadImage(b), i * m, j * m, m, m); algo = true; } }
      else for (let q = 0; q < CAPAS.length; q++) { const t = M.clave(q, x * 2 + i, y * 2 + j); if (!ver.has(t)) continue; const v = cuadros.get(t); c.drawImage(v ? v.x.canvas : await loadImage(await fs.promises.readFile(archivo(t)).catch(() => vacio().canvas.encodeSync('png'))), i * m, j * m, m, m); algo = true; }
    }
    const b = algo ? await c.canvas.encode('png') : Buffer.alloc(0); hechas.set(k, b); if (hechas.size > 400) hechas.delete(hechas.keys().next().value); fs.writeFile(f, b, () => {}); return b;
  }
  const minisViejas = () => { if (!estado.limpio) for (const k of ver.keys()) { let [, x, y] = M.partirClave(k); for (let l = 1; l <= NIVELES; l++) { x >>= 1; y >>= 1; minis.add(`${l}/${x}/${y}`); } } }; minisViejas();

  /* ---- Personas ---- */
  const claves = new Map(); // enlaces sin usar: resumen -> { u, hasta }
  function invitar({ u, nombre, staff }) {
    const p = gente[u] ||= { desde: ahora() }; p.n ||= String(nombre || '').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 24) || 'Artista'; p.staff = !!staff; escribir(D('gente.json'), gente);
    for (const [k, c] of claves) if (c.u === u || c.hasta < ahora()) claves.delete(k); const c = randomBytes(24).toString('hex'); claves.set(resumen(c), { u, hasta: ahora() + 10 * 60e3 }); return { clave: c, no: !!p.no };
  }
  function sesionDe(req) { const g = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${GALLETA}=`)), k = g && resumen(g.slice(GALLETA.length + 1)), s = k && Object.hasOwn(sesiones, k) ? sesiones[k] : null; if (!s) return null; if (ahora() - s.t > SESION_MS || !gente[s.u]) { delete sesiones[k]; return null; } if (ahora() - s.t > 24 * HORA) { s.t = ahora(); escribir(D('sesiones.json'), sesiones); } return gente[s.u].no ? null : s.u; }

  /* ---- Página ---- */
  const PANEL = path.join(__dirname, '..', 'panel'), LETRAS = path.join(__dirname, '..', 'assets', 'fuentes');
  const json = (res, c, x) => { res.writeHead(c, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(x)); };
  async function atender(req, res) {
    const { pathname, searchParams } = new URL(req.url, 'http://x'); let m;
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Robots-Tag', 'noindex');
    if (req.method === 'GET' && pathname === '/') {
      const nonce = randomBytes(16).toString('base64'), lee = f => fs.readFileSync(path.join(PANEL, f), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' blob:; connect-src 'self' wss://${String(req.headers.host).replace(/[^\w.:-]/g, '')}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
      return res.end(lee('lienzo.html').replace('<script>', () => `<script nonce="${nonce}">`).replace('/*LIENZO_JS*/', () => `${lee('lienzo-motor.js')}\n${lee('lienzo.js')}`));
    }
    if (req.method === 'POST' && pathname === '/entrar' && req.headers['x-panel'] === '1') {
      let t = ''; for await (const x of req) { t += x; if (t.length > 500) return json(res, 400, {}); } let c; try { c = JSON.parse(t).clave; } catch {} const k = resumen(c), q = claves.get(k); if (!q || q.hasta < ahora()) return json(res, 401, { error: 'Ese enlace ya se usó o caducó.' });
      claves.delete(k); const s = randomBytes(32).toString('hex'), suyas = Object.entries(sesiones).filter(([, x]) => x.u === q.u).sort((a, b) => a[1].t - b[1].t); for (const [v] of suyas.slice(0, Math.max(0, suyas.length - 4))) delete sesiones[v];
      sesiones[resumen(s)] = { u: q.u, t: ahora() }; escribir(D('sesiones.json'), sesiones); res.setHeader('Set-Cookie', `${GALLETA}=${s}; Path=/; Max-Age=${SESION_MS / 1000}; HttpOnly; Secure; SameSite=Strict`); return json(res, 200, { ok: true });
    }
    if (req.method !== 'GET') return json(res, 404, {});
    if (!sesionDe(req)) return json(res, 401, { error: 'sin sesión' });
    if ((m = /^\/c\/(\d)\/(\d{1,2})\/(\d{1,2})$/.exec(pathname))) {
      const k = M.clave(+m[1], +m[2], +m[3]); if (!ver.has(k)) return json(res, 404, {}); const v = ver.get(k), b = await enFila(async () => { const q = ver.get(k); return [q, await pngDe(k)]; });
      res.writeHead(200, { 'Content-Type': 'image/png', 'X-Ver': b[0], 'Cache-Control': +searchParams.get('v') === b[0] && v === b[0] ? 'private, max-age=31536000, immutable' : 'no-store' }); return res.end(b[1]);
    }
    if ((m = /^\/m\/(\d)\/(\d{1,2})\/(\d{1,2})$/.exec(pathname)) && +m[1] >= 1 && +m[1] <= NIVELES && +m[2] < LINEA >> +m[1] && +m[3] < LINEA >> +m[1]) {
      const b = await mini(+m[1], +m[2], +m[3]), e = `"${createHash('sha1').update(b).digest('hex').slice(0, 16)}"`; res.setHeader('ETag', e); res.setHeader('Cache-Control', 'private, no-cache'); if (req.headers['if-none-match'] === e) { res.writeHead(304); return res.end(); }
      res.writeHead(b.length ? 200 : 204, { 'Content-Type': 'image/png' }); return res.end(b);
    }
    if ((m = /^\/f\/([A-Za-z0-9]+)\.ttf$/.exec(pathname)) && fs.existsSync(path.join(LETRAS, `${m[1]}.ttf`))) { res.writeHead(200, { 'Content-Type': 'font/ttf', 'Cache-Control': 'private, max-age=2592000' }); return res.end(fs.readFileSync(path.join(LETRAS, `${m[1]}.ttf`))); }
    json(res, 404, {});
  }
  const servidor = http.createServer((req, res) => { atender(req, res).catch(e => { console.error('[LIENZO]', e.message); if (!res.headersSent) json(res, 500, {}); else res.destroy(); }); });

  /* ---- En vivo ---- */
  const wss = new WebSocketServer({ noServer: true, maxPayload: TOPE.mensaje, perMessageDeflate: false });
  servidor.on('upgrade', (req, s, cab) => {
    const no = c => { s.end(`HTTP/1.1 ${c} X\r\nConnection: close\r\n\r\n`); }, u = sesionDe(req); let origen = ''; try { origen = new URL(req.headers.origin).host; } catch {}
    if (req.url !== '/vivo' || origen !== req.headers.host) return no(403); if (!u) return no(401); const mias = [...wss.clients].filter(c => c.u === u); if (mias.length >= TOPE.pestanas) mias[0].close(4001, 'otra'); if (wss.clients.size >= TOPE.conectados) return no(503);
    wss.handleUpgrade(req, s, cab, c => { c.u = u; c.id = randomBytes(5).toString('hex'); entrar(c); });
  });
  const mandar = (c, x) => { if (c.readyState === 1 && c.bufferedAmount < 20e6) c.send(typeof x === 'string' ? x : JSON.stringify(x)); };
  const atodos = (x, menos) => { const t = JSON.stringify(x); for (const c of wss.clients) if (c !== menos) mandar(c, t); };
  const presentes = () => { const r = {}; for (const c of wss.clients) r[c.id] = { u: c.u, n: gente[c.u]?.n, v: c.vista && [Math.round(c.vista[0] + c.vista[2] / 2), Math.round(c.vista[1] + c.vista[3] / 2)] }; return r; };
  const zonasDe = u => zonas.map(z => ({ ...z, n: gente[z.u]?.n || 'Alguien', mia: z.u === u }));
  const contarZonas = () => { for (const c of wss.clients) mandar(c, { t: 'zonas', l: zonasDe(c.u) }); };
  const ve = (c, ks) => { const v = c.vista; return v && ks.some(k => { const [, x, y] = M.partirClave(k); return x * CUADRO < v[0] + v[2] && (x + 1) * CUADRO > v[0] && y * CUADRO < v[1] + v[3] && (y + 1) * CUADRO > v[1]; }); };
  const versiones = ks => Object.fromEntries(ks.map(k => [k, ver.get(k)]));
  function entrar(c) {
    c.cubo = { puntos: 6000, acciones: 40, imagenes: 12, vivos: 60, t: ahora() }; c.on('error', () => {}); c.on('pong', () => { c.muerto = false; });
    mandar(c, { t: 'hola', id: c.id, u: c.u, n: gente[c.u].n, staff: !!gente[c.u].staff, ver: Object.fromEntries(ver), zonas: zonasDe(c.u), gente: presentes(), pausa, max: { zona: TOPE.zona, zonas: TOPE.zonas } }); atodos({ t: 'gente', l: presentes() }, c);
    c.on('close', () => { atodos({ t: 'gente', l: presentes() }); atodos({ t: 'vivo', de: c.id, fin: 1 }); });
    c.on('message', (d, binario) => { recibir(c, d, binario).catch(e => { console.error('[LIENZO]', e.message); mandar(c, { t: 'aviso', x: 'Algo falló. Prueba otra vez.' }); }); });
  }
  // Cada quien puede gastar tanto por segundo; se va rellenando
  const RITMO = { puntos: 1500, acciones: 8, imagenes: 0.8, vivos: 25 }, LLENO = { puntos: 9000, acciones: 50, imagenes: 15, vivos: 80 };
  function gastar(c, que, cuanto = 1) { const q = c.cubo, t = ahora(), s = (t - q.t) / 1000; q.t = t; for (const k in RITMO) q[k] = Math.min(LLENO[k], q[k] + s * RITMO[k]); if (q[que] < cuanto) return false; q[que] -= cuanto; return true; }

  async function recibir(c, d, binario) {
    let x, resto = null; if (binario) { const l = d.length > 4 ? d.readUInt32LE(0) : 0; if (!l || l > 1e6 || l > d.length - 4) return; x = JSON.parse(d.toString('utf8', 4, 4 + l)); resto = d.subarray(4 + l); } else { if (d.length > 400e3) return; x = JSON.parse(d.toString()); }
    if (!x || typeof x !== 'object') return; const u = c.u, yo = gente[u]; if (yo.no) return c.close(4003, 'fuera');
    const no = m => mandar(c, { t: 'no', r: x.r, x: m });
    if (x.t === 'vista') { if (Array.isArray(x.v) && x.v.length === 4 && x.v.every(Number.isFinite)) c.vista = x.v; return; }
    if (x.t === 'vivo') { // lo que se está pintando ahora mismo: solo se reenvía a quien mira por ahí
      if (!Array.isArray(x.pts) || x.pts.length > 900 || !x.pts.every(Number.isFinite) || !gastar(c, 'vivos')) return; const o = x.o && M.limpiar({ ...x.o, h: 'trazo', pts: x.pts.length ? x.pts.slice(0, 3) : [0, 0, 1] }); if (x.o && !o) return; if (o) delete o.pts;
      const [a, b] = x.pts, k = [M.clave(0, Math.floor(a / CUADRO), Math.floor(b / CUADRO))], t = JSON.stringify({ t: 'vivo', de: c.id, n: yo.n, o, pts: x.pts, i: x.i ? 1 : 0, fin: x.fin ? 1 : 0 }); for (const z of wss.clients) if (z !== c && (x.fin || ve(z, k))) mandar(z, t); return;
    }
    if (x.t === 'op') {
      if (sinEspacio) return no('El servidor se quedó sin espacio. Avisa a la dueña.'); if (pausa && !yo.staff) return no('El lienzo está en pausa.'); const o = M.limpiar(x.o); if (!o) return no('Ese trazo no se pudo guardar.');
      if (!gastar(c, 'acciones') || (o.h === 'trazo' && !gastar(c, 'puntos', o.pts.length / 3)) || (o.h === 'img' && !gastar(c, 'imagenes')) || espera > 300) return no('Vas muy rápido. Espera un momento.');
      let imgs = null, bufs = null; if (o.h === 'img') {
        const ls = x.o.partes.map(p => p.l); if (!resto || !ls.every(l => Number.isInteger(l) && l > 0) || ls.reduce((a, b) => a + b, 0) !== resto.length || resto.length > TOPE.imagen) return no('Esa imagen no se pudo leer.');
        let en = 0; bufs = ls.map(l => resto.subarray(en, en += l)); for (const [i, b] of bufs.entries()) { const t = tipoImagen(b), p = o.partes[i]; if (!t || medidasDe(b, t).some((v, j) => v !== [p.w, p.h][j])) return no('Esa imagen no se pudo leer.'); } imgs = await Promise.all(bufs.map(b => loadImage(Buffer.from(b)))).catch(() => null); if (!imgs) return no('Esa imagen no se pudo leer.');
      }
      const h = await enFila(() => { olvidarRehacer(u); return hacer(u, o, imgs); }); if (!h) return no(''); const { ks } = h, cab = { t: 'op', de: c.id, o, ...h }; mandar(c, { t: 'si', r: x.r, ...h });
      let t; if (o.h === 'trazo') t = JSON.stringify(cab); else { const j = Buffer.from(JSON.stringify({ ...cab, o: { ...o, partes: o.partes.map((p, i) => ({ ...p, l: bufs[i].length })) } })), l = Buffer.alloc(4); l.writeUInt32LE(j.length); t = Buffer.concat([l, j, resto]); }
      for (const z of wss.clients) if (z !== c && z.readyState === 1 && ve(z, ks) && z.bufferedAmount < 20e6) z.send(t); return;
    }
    if (x.t === 'des' || x.t === 'reh') { if (!gastar(c, 'acciones')) return; const ks = await enFila(() => deshacer(u, x.t === 'reh')); if (!ks) return mandar(c, { t: 'aviso', x: x.t === 'des' ? 'No hay nada más que deshacer' : 'No hay nada que rehacer' }); return atodos({ t: 'rep', k: versiones(ks) }); }
    if (x.t === 'nombre') { const v = String(x.n || '').replace(/[\x00-\x1f<>\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 24); if (!v || !gastar(c, 'imagenes')) return; yo.n = v; escribir(D('gente.json'), gente); atodos({ t: 'gente', l: presentes() }); return contarZonas(); }
    if (x.t === 'zona') {
      const z = Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, Math.round(Number(x[k]))])); if (!Object.values(z).every(Number.isFinite) || z.x < 0 || z.y < 0 || z.x + z.w > LADO || z.y + z.h > LADO || z.w < 64 || z.h < 64) return no('Esa zona no cabe en el lienzo.');
      if (z.w > TOPE.zona || z.h > TOPE.zona) return no(`Una zona puede medir hasta ${TOPE.zona} × ${TOPE.zona}.`); if (!yo.staff && zonas.filter(q => q.u === u).length >= TOPE.zonas) return no(`Puedes reservar hasta ${TOPE.zonas} zonas. Libera una para reservar otra.`); if (zonas.some(q => q.x < z.x + z.w && q.x + q.w > z.x && q.y < z.y + z.h && q.y + q.h > z.y)) return no('Se cruza con una zona que ya está reservada.');
      zonas.push({ id: randomBytes(5).toString('hex'), u, ...z, abierta: false, t: ahora() }); escribir(D('zonas.json'), zonas); return contarZonas();
    }
    if (x.t === 'zonafuera' || x.t === 'zonaabre') { const i = zonas.findIndex(q => q.id === x.id && (q.u === u || yo.staff)); if (i < 0) return; if (x.t === 'zonafuera') zonas.splice(i, 1); else zonas[i].abierta = !zonas[i].abierta; escribir(D('zonas.json'), zonas); return contarZonas(); }
    if (!yo.staff) return; // lo de abajo es solo para la dueña y los owners
    if (x.t === 'quien') return mandar(c, { t: 'quien', l: quienes(x.x, x.y) });
    if (x.t === 'limpiar') { const ks = await enFila(() => deshacerTodo(x.u)); atodos({ t: 'rep', k: versiones(ks) }); return mandar(c, { t: 'aviso', x: ks.length ? 'Quité lo último que pintó' : 'No queda nada reciente que quitar. Usa «Volver atrás».' }); }
    if (x.t === 'vetar') { const p = Object.hasOwn(gente, x.u) ? gente[x.u] : null; if (!p || p.staff) return no('A esa persona no se la puede vetar.'); p.no = !!x.si; if (!p.no) delete p.no; escribir(D('gente.json'), gente); if (p.no) for (const z of wss.clients) if (z.u === x.u) z.close(4003, 'fuera'); return mandar(c, { t: 'aviso', x: p.no ? `${p.n} ya no puede entrar` : `${p.n} puede volver a entrar` }); }
    if (x.t === 'atras') { const r = Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, Math.round(Number(x[k]))])), h = Number(x.horas); if (!Object.values(r).every(Number.isFinite) || r.x < 0 || r.y < 0 || r.w < 1 || r.h < 1 || r.w > 4096 || r.h > 4096 || !(h > 0 && h < 24 * 400)) return; const ks = await enFila(() => restaurar(r, ahora() - h * HORA)); atodos({ t: 'rep', k: versiones(ks) }); return mandar(c, { t: 'aviso', x: ks.length ? 'Zona devuelta a como estaba' : 'Esa zona no ha cambiado desde entonces' }); }
    if (x.t === 'pausa') { pausa = !!x.si; guardarEstado(false); return atodos({ t: 'pausa', si: pausa }); }
  }
  const reloj = setInterval(guardar, guardarCada), rapido = setInterval(() => { if (nuevos.size) { const k = versiones([...nuevos]); nuevos.clear(); atodos({ t: 'ver', k }); } }, 1500);
  const latido = setInterval(() => { for (const c of wss.clients) { if (c.muerto) { c.terminate(); continue; } c.muerto = true; c.ping(); } }, 30e3); servidor.on('close', () => clearInterval(latido));
  const repasarStaff = l => { for (const u in gente) gente[u].staff = l.includes(u); escribir(D('gente.json'), gente); };
  return { servidor, invitar, repasarStaff, cerrar, guardar, wss, ver, gente };
}

if (require.main === module) {
  const [, , carpeta, socket] = process.argv;
  try { os.setPriority(5); } catch {}
  fs.mkdirSync(carpeta, { recursive: true });
  const L = crear(carpeta); fs.rmSync(socket, { force: true });
  process.umask(0o077); L.servidor.listen(socket, () => process.send?.({ listo: 1 }));
  let ido = false; const irse = () => { if (ido) return; ido = true; L.cerrar(); process.exit(0); };
  process.on('message', x => { if (x.invitar) process.send({ r: x.r, ...L.invitar(x.invitar) }); if (x.staff) L.repasarStaff(x.staff); });
  for (const s of ['SIGTERM', 'SIGINT', 'disconnect']) process.on(s, irse);
}
module.exports = { crear };
