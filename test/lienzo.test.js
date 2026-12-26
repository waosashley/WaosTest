require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const WebSocket = require('ws');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const M = require('../panel/lienzo-motor');
const Servidor = require('../lib/lienzo-servidor');

const HORA = 3600e3, carpetas = new Set();
test.after(() => { for (const c of carpetas) fs.rmSync(c, { recursive: true, force: true }); });
async function abrir(t, carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'lienzo-')), opciones = {}) {
  const L = Servidor.crear(carpeta, { guardarCada: 1e9, ...opciones }); await new Promise(r => L.servidor.listen(0, '127.0.0.1', r));
  const base = `127.0.0.1:${L.servidor.address().port}`; let cerrado = false; const cerrar = () => { if (!cerrado) { cerrado = true; L.cerrar(); } }; carpetas.add(carpeta); t.after(cerrar);
  async function entrar(u, datos = {}) {
    const { clave } = L.invitar({ u, nombre: u, ...datos }), r = await fetch(`http://${base}/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave }) }), galleta = (r.headers.get('set-cookie') || '').split(';')[0];
    const pedir = (ruta, cab) => fetch(`http://${base}/${ruta}`, { headers: { Cookie: galleta, ...cab } });
    const conectar = (origen = `http://${base}`) => new Promise((bien, mal) => {
      const w = new WebSocket(`ws://${base}/vivo`, { headers: { Cookie: galleta, Origin: origen } }), llegan = [], esperan = []; let n = 0;
      w.on('message', (d, b) => { const x = b ? { ...JSON.parse(d.toString('utf8', 4, 4 + d.readUInt32LE(0))), bytes: d.length } : JSON.parse(d); const i = esperan.findIndex(e => e.f(x)); if (i >= 0) esperan.splice(i, 1)[0].ok(x); else llegan.push(x); });
      const espera = f => { const i = llegan.findIndex(f); return i >= 0 ? Promise.resolve(llegan.splice(i, 1)[0]) : new Promise((ok, no) => { const z = setTimeout(() => no(new Error('no llegó')), 5000); esperan.push({ f, ok: x => { clearTimeout(z); ok(x); } }); }); };
      const manda = x => w.send(JSON.stringify(x)), pintar = o => { const r = ++n; manda({ t: 'op', r, o }); return espera(x => (x.t === 'si' || x.t === 'no') && x.r === r); };
      const imagen = (o, cvs) => { const bs = cvs.map(c => (Buffer.isBuffer(c) ? c : c.toBuffer('image/png'))), r = ++n, j = Buffer.from(JSON.stringify({ t: 'op', r, o: { ...o, partes: o.partes.map((p, i) => ({ ...p, l: bs[i].length })) } })), l = Buffer.alloc(4); l.writeUInt32LE(j.length); w.send(Buffer.concat([l, j, ...bs])); return espera(x => (x.t === 'si' || x.t === 'no') && x.r === r); };
      w.on('open', async () => { const hola = await espera(x => x.t === 'hola'); manda({ t: 'vista', v: [0, 0, 4000, 4000] }); bien({ w, espera, manda, pintar, imagen, hola, llegan }); }); w.on('unexpected-response', (_q, r) => mal(new Error(String(r.statusCode)))); w.on('error', mal);
    });
    return { status: r.status, galleta, pedir, conectar };
  }
  return { L, base, carpeta, entrar, cerrar };
}
const linea = (x0, y0, x1, y1, extra = {}) => ({ h: 'trazo', c: 1, p: 'fija', col: '#ff0000', t: 20, op: 1, m: 'normal', s: 1, pts: [x0, y0, 1, (x0 + x1) / 2, (y0 + y1) / 2, 1, x1, y1, 1], ...extra });
async function color(quien, x, y, c = 1) { const r = await quien.pedir(`c/${c}/${Math.floor(x / 512)}/${Math.floor(y / 512)}?v=0`); if (r.status === 404) return '0,0,0,0'; const cv = createCanvas(512, 512), k = cv.getContext('2d'); k.drawImage(await loadImage(Buffer.from(await r.arrayBuffer())), 0, 0); return [...k.getImageData(x % 512, y % 512, 1, 1).data].join(); }

test('motor: un trazo sale igual de golpe que poco a poco, y nada raro pasa la validación', () => {
  const m = M.crear(createCanvas);
  for (const p of Object.keys(M.PINCELES)) {
    const pts = []; for (let i = 0; i <= 20; i++) pts.push(400 + i * 12, 480 + Math.round(Math.sin(i / 3) * 40), i / 20);
    const o = M.limpiar({ h: 'trazo', c: 0, p, col: '#3366cc', t: 18, s: 9, pts, sim: { t: 'r', x: 512, y: 512, n: 3 } }), a = m.trazoDe(o), b = new m.Trazo(o); for (let i = 0; i < pts.length; i += 3) b.mas(pts[i], pts[i + 1], pts[i + 2]); b.fin();
    assert.deepEqual([...a.hojas.keys()], [...b.hojas.keys()]);
    for (const [k, x] of a.hojas) { assert.ok(Buffer.from(x.getImageData(0, 0, 512, 512).data).equals(Buffer.from(b.hojas.get(k).getImageData(0, 0, 512, 512).data)), p); }
    // y rehacer un solo cuadro da lo mismo que rehacerlos todos
    const k = [...a.hojas.keys()][0], s = m.trazoDe(o, k); assert.deepEqual([...s.hojas.keys()], [k]); assert.ok(Buffer.from(s.hojas.get(k).getImageData(0, 0, 512, 512).data).equals(Buffer.from(a.hojas.get(k).getImageData(0, 0, 512, 512).data)), `${p} solo`);
  }
  const b = linea(0, 0, 9, 9); assert.equal(M.limpiar({ ...b, p: 'constructor' }), null); assert.equal(M.limpiar({ ...b, c: 9 }), null); assert.equal(M.limpiar({ ...b, pts: [1, 2, 'x'] }), null); assert.equal(M.limpiar({ ...b, col: 'red' }).col, '#000000'); assert.equal(M.limpiar(null), null);
  const largo = []; for (let i = 0; i < 3000; i++) largo.push(i % 2 ? 0 : 16000, 0, 1); assert.equal(M.limpiar({ ...b, p: 'pluma', t: 1, pts: largo }), null, 'demasiado trabajo'); assert.equal(M.limpiar({ h: 'img', c: 0, partes: [{ x: 0, y: 0, w: 99999, h: 2 }] }), null);
});

test('hace falta entrar con un enlace propio, que sirve una vez', async t => {
  const { base, L, entrar } = await abrir(t), ana = await entrar('ana'); assert.equal(ana.status, 200);
  assert.equal((await fetch(`http://${base}/c/0/0/0`)).status, 401); assert.equal((await fetch(`http://${base}/m/5/0/0`)).status, 401);
  const { clave } = L.invitar({ u: 'eva', nombre: 'Eva' }), usar = () => fetch(`http://${base}/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave }) }).then(r => r.status); assert.deepEqual([await usar(), await usar()], [200, 401]);
  await assert.rejects(ana.conectar('https://otra.example'), /403/); await assert.rejects(new Promise((_, mal) => { new WebSocket(`ws://${base}/vivo`, { headers: { Origin: `http://${base}` } }).on('error', mal); }), /401/);
  const html = await (await fetch(`http://${base}/`)).text(); assert.match(html, /<script nonce=/); assert.doesNotMatch(html, /LIENZO_JS/);
  for (const r of ['..%2f..%2fpackage.json', 'f/../../package.ttf', 'c/9/0/0', 'c/0/99/0', 'estado.json']) assert.equal((await ana.pedir(r)).status, 404, r);
});

test('pintan varias personas a la vez, cada quien deshace lo suyo y todo sigue al reabrir', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), a = await ana.conectar(), b = await beto.conectar();
  const r = await a.pintar(linea(400, 100, 700, 100)); assert.equal(r.t, 'si'); assert.deepEqual(r.ks.sort(), ['1/0/0', '1/1/0']); const visto = await b.espera(x => x.t === 'op'); assert.deepEqual([visto.id, visto.o.p], [r.id, 'fija']);
  await b.pintar(linea(500, 60, 500, 140, { col: '#0000ff' })); assert.equal(await color(ana, 500, 100), '0,0,255,255'); assert.equal(await color(ana, 600, 100), '255,0,0,255');
  a.manda({ t: 'des' }); await a.espera(x => x.t === 'rep'); assert.equal(await color(beto, 600, 100), '0,0,0,0'); assert.equal(await color(beto, 500, 100), '0,0,255,255', 'lo de Beto se queda');
  a.manda({ t: 'des' }); assert.match((await a.espera(x => x.t === 'aviso')).x, /nada más/); a.manda({ t: 'reh' }); await a.espera(x => x.t === 'rep'); assert.equal(await color(beto, 600, 100), '255,0,0,255'); assert.equal(await color(beto, 500, 100), '0,0,255,255', 'y en su orden');
  await b.pintar(linea(560, 100, 640, 100, { m: 'borrar', t: 30 })); assert.equal(await color(ana, 600, 100), '0,0,0,0');
  const mini = createCanvas(512, 512), k = mini.getContext('2d'); const pintarMini = async q => { k.clearRect(0, 0, 512, 512); k.drawImage(await loadImage(Buffer.from(await (await q.pedir('m/1/0/0')).arrayBuffer())), 0, 0); return k.getImageData(250, 50, 1, 1).data[2]; }; assert.ok(await pintarMini(ana) > 200);
  s.cerrar(); const s2 = await abrir(t, s.carpeta), eva = { pedir: (ruta) => fetch(`http://${s2.base}/${ruta}`, { headers: { Cookie: ana.galleta } }) };
  assert.equal(await color(eva, 500, 100), '0,0,255,255'); assert.equal(await color(eva, 600, 100), '0,0,0,0'); assert.ok(await pintarMini(eva) > 200);
});

test('muchas acciones: el cuadro queda igual aunque las viejas ya no se puedan deshacer', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), a = await ana.conectar(), b = await beto.conectar(); await a.pintar(linea(20, 500, 900, 500, { col: '#00ff00' }));
  for (let i = 0; i < 70; i++) { const c = i % 2 ? a : b; let r = await c.pintar(linea(20, 10 + i * 5, 300, 10 + i * 5, { col: '#0000ff', t: 2 })); if (r.t === 'no') { await new Promise(z => setTimeout(z, 400)); r = await c.pintar(linea(20, 10 + i * 5, 300, 10 + i * 5, { col: '#0000ff', t: 2 })); } assert.equal(r.t, 'si'); }
  b.manda({ t: 'des' }); await b.espera(x => x.t === 'rep'); assert.equal(await color(ana, 100, 10 + 68 * 5), '0,0,0,0'); assert.equal(await color(ana, 100, 10), '0,0,255,255'); assert.equal(await color(ana, 400, 500), '0,255,0,255');
});

test('imágenes: solo las de verdad y de las medidas que dicen', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), a = await ana.conectar(), b = await beto.conectar(), c = createCanvas(40, 30), k = c.getContext('2d'); k.fillStyle = '#00aa00'; k.fillRect(0, 0, 40, 30);
  assert.equal((await a.imagen({ h: 'img', c: 2, op: 1, partes: [{ x: 500, y: 10, w: 40, h: 30 }] }, [c])).t, 'si'); assert.equal(await color(ana, 505, 20, 2), '0,170,0,255'); assert.equal(await color(ana, 530, 20, 2), '0,170,0,255'); assert.ok((await b.espera(x => x.t === 'op')).bytes > 100);
  assert.equal((await a.imagen({ h: 'img', c: 2, op: 1, partes: [{ x: 0, y: 0, w: 41, h: 30 }] }, [c])).t, 'no'); assert.equal((await a.imagen({ h: 'img', c: 2, op: 1, partes: [{ x: 0, y: 0, w: 40, h: 30 }] }, [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>'.padEnd(80))])).t, 'no');
});

test('zonas reservadas: nadie más pinta dentro, y no se pueden cruzar', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), a = await ana.conectar(), b = await beto.conectar(); a.manda({ t: 'zona', x: 100, y: 100, w: 300, h: 300 }); const z = (await b.espera(x => x.t === 'zonas' && x.l.length)).l[0]; assert.deepEqual([z.mia, z.n], [false, 'ana']);
  await b.pintar(linea(20, 200, 480, 200)); assert.equal(await color(ana, 50, 200), '255,0,0,255'); assert.equal(await color(ana, 250, 200), '0,0,0,0'); await a.pintar(linea(150, 200, 350, 200)); assert.equal(await color(ana, 250, 200), '255,0,0,255');
  b.manda({ t: 'zona', x: 350, y: 350, w: 200, h: 200 }); assert.match((await b.espera(x => x.t === 'no')).x, /cruza/); b.manda({ t: 'zona', x: 3000, y: 0, w: 5000, h: 200 }); assert.match((await b.espera(x => x.t === 'no')).x, /hasta 2048/); b.manda({ t: 'zonafuera', id: z.id }); b.manda({ t: 'zona', x: 1000, y: 0, w: 200, h: 200 }); assert.equal((await b.espera(x => x.t === 'zonas' && x.l.length > 1)).l.length, 2, 'no quitó la de Ana');
});

test('moderación: ver quién pintó, quitarlo, vetar y volver atrás en el tiempo', async t => {
  let ahora = Date.now() - 20 * HORA; const s = await abrir(t, undefined, { ahora: () => ahora }), jefa = await s.entrar('jefa', { staff: true }), malo = await s.entrar('malo'), j = await jefa.conectar(), m = await malo.conectar();
  assert.deepEqual([j.hola.staff, m.hola.staff], [true, false]); const poner = async () => { await s.L.guardar(); for (const f of fs.readdirSync(path.join(s.carpeta, 'cuadros'))) fs.utimesSync(path.join(s.carpeta, 'cuadros', f), ahora / 1000, ahora / 1000); };
  await j.pintar(linea(50, 50, 400, 50, { col: '#00ff00' })); await poner(); ahora += 10 * HORA; await m.pintar(linea(50, 50, 400, 50, { t: 60 })); assert.equal(await color(jefa, 200, 50), '255,0,0,255'); await poner();
  for (const x of [{ t: 'quien', x: 100, y: 50 }, { t: 'limpiar', u: 'jefa' }, { t: 'vetar', u: 'jefa', si: true }, { t: 'pausa', si: true }, { t: 'atras', x: 0, y: 0, w: 500, h: 500, horas: 5 }]) m.manda(x); assert.equal((await m.pintar(linea(900, 900, 910, 910))).t, 'si', 'sin permiso no pasa nada');
  j.manda({ t: 'quien', x: 100, y: 50 }); assert.deepEqual((await j.espera(x => x.t === 'quien')).l.map(p => p.u), ['malo', 'jefa']);
  ahora += 2 * HORA; j.manda({ t: 'atras', x: 0, y: 0, w: 300, h: 512, horas: 8 }); await j.espera(x => x.t === 'rep'); assert.equal(await color(jefa, 200, 50), '0,255,0,255'); assert.equal(await color(jefa, 350, 50), '255,0,0,255', 'solo la zona elegida');
  await m.pintar(linea(1200, 1200, 1300, 1200)); j.manda({ t: 'limpiar', u: 'malo' }); await j.espera(x => x.t === 'rep'); assert.equal(await color(jefa, 1250, 1200), '0,0,0,0');
  const ido = new Promise(r => m.w.on('close', r)); j.manda({ t: 'vetar', u: 'malo', si: true }); assert.equal(await ido, 4003); assert.equal((await malo.pedir('c/1/0/0')).status, 401);
});

test('el bot pasa la página y la conexión en vivo al proceso del lienzo, sin darle sus claves', async t => {
  const Dominio = require('../lib/dominio'), Lienzo = require('../lib/lienzo'), U = require('../lib/utils'); let fn; t.mock.method(Dominio, 'activo', () => true); t.mock.method(Dominio, 'direccion', () => 'https://lienzo.prueba/'); t.mock.method(Dominio, 'servir', (_s, f, v) => { fn = f; f.alSubir = v; return { url: 'https://lienzo.prueba/', cerrar() {} }; });
  U.activarDuenaPrincipal('100@s.whatsapp.net'); const p = await Lienzo.identificar(['521111@s.whatsapp.net', '9001@lid']), otra = await Lienzo.identificar(['9001@lid']); assert.equal(p.id, otra.id); assert.doesNotMatch(p.id, /521111|9001/);
  const { url } = await Lienzo.enlace(p, 'Ana'), puente = http.createServer(fn); puente.on('upgrade', fn.alSubir); await new Promise(r => puente.listen(0, '127.0.0.1', r)); t.after(() => { Lienzo.cerrar(); puente.close(); puente.closeAllConnections(); });
  const base = `127.0.0.1:${puente.address().port}`, r = await fetch(`http://${base}/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave: url.split('=')[1] }) }); assert.equal(r.status, 200);
  const w = new WebSocket(`ws://${base}/vivo`, { headers: { Cookie: r.headers.get('set-cookie').split(';')[0], Origin: `http://${base}` } }), hola = await new Promise((ok, no) => { w.on('message', d => ok(JSON.parse(d))); w.on('error', no); }); assert.deepEqual([hola.t, hola.n, hola.staff], ['hola', 'Ana', false]); w.close();
  assert.doesNotMatch(JSON.stringify(hola), /521111|9001/);
});
