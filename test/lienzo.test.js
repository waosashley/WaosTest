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
  const b = linea(0, 0, 9, 9); assert.equal(M.limpiar({ ...b, p: 'constructor' }), null); assert.equal(M.limpiar({ ...b, c: -1 }), null); assert.equal(M.limpiar({ ...b, pts: [1, 2, 'x'] }), null); assert.equal(M.limpiar({ ...b, col: 'red' }).col, '#000000'); assert.equal(M.limpiar(null), null);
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

test('lo de la dueña pasa antes, y los demás también avanzan', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), jefa = await s.entrar('jefa', { duena: true }), a = await ana.conectar(), d = await jefa.conectar(), orden = [];
  const suyos = Array.from({ length: 30 }, (_, i) => a.pintar(linea(100, 100 + i * 10, 900, 100 + i * 10)).then(r => orden.push([r.id, 'ana', r.t]))); const mios = Array.from({ length: 10 }, (_, i) => d.pintar(linea(2000, 100 + i * 10, 2500, 100 + i * 10)).then(r => orden.push([r.id, 'jefa', r.t])));
  await Promise.all([...suyos, ...mios]); assert.ok(orden.every(x => x[2] === 'si')); orden.sort((x, y) => x[0] - y[0]); const q = orden.map(x => x[1]);
  assert.ok(q.lastIndexOf('jefa') < q.lastIndexOf('ana'), 'la dueña acaba antes aunque llegó después'); const desde = q.indexOf('jefa'); assert.ok(q.slice(desde, q.lastIndexOf('jefa')).includes('ana'), 'los demás no se quedan parados');
  assert.equal(await color(ana, 500, 390, 1), '255,0,0,255'); assert.equal(await color(jefa, 2200, 190, 1), '255,0,0,255');
});

test('de lejos llega un resumen de lo que se pinta, salvo lo privado', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), jefa = await s.entrar('jefa', { duena: true }), a = await ana.conectar(), b = await beto.conectar(), d = await jefa.conectar(), pts = Array.from({ length: 60 }, (_, i) => [900 + i, 900, 1]).flat(), o = { h: 'trazo', c: 1, p: 'fija', col: '#ff0000', t: 20, op: 1, m: 'normal', s: 1 };
  b.manda({ t: 'vista', v: [0, 0, 16384, 16384], lejos: 1 }); await new Promise(z => setTimeout(z, 80)); a.manda({ t: 'vivo', i: 1, o, pts }); const m = await b.espera(x => x.t === 'vivo'); assert.equal(m.n, a.hola.n); assert.equal(m.o.col, '#ff0000'); assert.ok(m.pts.length <= 27); assert.deepEqual(m.pts.slice(-3), [959, 900, 1]);
  const visto = b.espera(x => x.t === 'op').then(() => 'op', () => 'nada'); assert.equal((await a.pintar(linea(900, 900, 1000, 900))).t, 'si'); assert.equal(await Promise.race([visto, new Promise(z => setTimeout(z, 200, 'nada'))]), 'nada', 'el trazo entero no hace falta');
  d.manda({ t: 'capa', a: 'nueva', priv: 1 }); const { id } = await d.espera(x => x.t === 'capas' && x.id !== undefined); d.manda({ t: 'vivo', i: 1, o: { ...o, c: id }, pts }); assert.equal(await Promise.race([b.espera(x => x.t === 'vivo' && x.n === d.hola.n && x.pts.length).then(() => 'se ve', () => 'nada'), new Promise(z => setTimeout(z, 200, 'nada'))]), 'nada');
});

test('pintan varias personas a la vez, cada quien deshace lo suyo y todo sigue al reabrir', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), a = await ana.conectar(), b = await beto.conectar();
  const r = await a.pintar(linea(400, 100, 700, 100)); assert.equal(r.t, 'si'); assert.deepEqual(r.ks.sort(), ['1/0/0', '1/1/0']); const visto = await b.espera(x => x.t === 'op'); assert.deepEqual([visto.id, visto.o.p], [r.id, 'fija']);
  await b.pintar(linea(500, 60, 500, 140, { col: '#0000ff' })); assert.equal(await color(ana, 500, 100), '0,0,255,255'); assert.equal(await color(ana, 600, 100), '255,0,0,255');
  a.manda({ t: 'des' }); await a.espera(x => x.t === 'rep'); assert.equal(await color(beto, 600, 100), '0,0,0,0'); assert.equal(await color(beto, 500, 100), '0,0,255,255', 'lo de Beto se queda');
  a.manda({ t: 'des' }); assert.match((await a.espera(x => x.t === 'aviso')).x, /nada más/); a.manda({ t: 'reh' }); await a.espera(x => x.t === 'rep'); assert.equal(await color(beto, 600, 100), '255,0,0,255'); assert.equal(await color(beto, 500, 100), '0,0,255,255', 'y en su orden');
  await a.pintar(linea(560, 100, 640, 100, { m: 'borrar', t: 30 })); assert.equal(await color(ana, 600, 100), '0,0,0,0');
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
  U.activarDuenaPrincipal('100@s.whatsapp.net'); const foto = createCanvas(300, 200).toBuffer('image/png'), fotos = http.createServer((_q, r) => r.end(foto)); await new Promise(r => fotos.listen(0, '127.0.0.1', r)); t.after(() => { fotos.close(); fotos.closeAllConnections(); });
  const sock = { profilePictureUrl: async () => `http://127.0.0.1:${fotos.address().port}/` }, p = await Lienzo.identificar(['521111@s.whatsapp.net', '9001@lid'], sock), otra = await Lienzo.identificar(['9001@lid']); assert.equal(p.id, otra.id); assert.doesNotMatch(p.id, /521111|9001/);
  const { url } = await Lienzo.enlace(p, 'Ana'), puente = http.createServer(fn); puente.on('upgrade', fn.alSubir); await new Promise(r => puente.listen(0, '127.0.0.1', r)); t.after(() => { Lienzo.cerrar(); puente.close(); puente.closeAllConnections(); });
  const base = `127.0.0.1:${puente.address().port}`, r = await fetch(`http://${base}/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave: url.split('=')[1] }) }); assert.equal(r.status, 200);
  const w = new WebSocket(`ws://${base}/vivo`, { headers: { Cookie: r.headers.get('set-cookie').split(';')[0], Origin: `http://${base}` } }), hola = await new Promise((ok, no) => { w.on('message', d => ok(JSON.parse(d))); w.on('error', no); }); assert.deepEqual([hola.t, hola.n, hola.staff, hola.duena], ['hola', 'Ana', false, false]); w.close();
  let f; for (let i = 0; i < 50 && f?.status !== 200; i++) { await new Promise(z => setTimeout(z, 60)); f = await fetch(`http://${base}/p/${p.id}`, { headers: { Cookie: r.headers.get('set-cookie').split(';')[0] } }); } assert.equal(f.status, 200, 'su foto de perfil'); const m = await loadImage(Buffer.from(await f.arrayBuffer())); assert.deepEqual([m.width, m.height], [160, 160]);
  assert.doesNotMatch(JSON.stringify(hola), /521111|9001/);
});

test('nombres: nada de identificadores raros; sin nombre, el número de teléfono', async t => {
  const { nombreLimpio } = require('../lib/lienzo-nombre'), { telefono } = require('../lib/lienzo'); for (const n of ['@7193181918337181', '7193181918337181', '71931819@lid', '+52 55 1234 5678', '٧١٩٣١٨١٩١٨', '\u200b\u200e', '   ', '', null, undefined]) assert.equal(nombreLimpio(n), '', String(n)); for (const n of ['Ana 💜', 'Luis 2008', '李', '✨', 'ana.art']) assert.equal(nombreLimpio(n), n);
  assert.equal(telefono(['7193181918337181@lid', '5215512345678@s.whatsapp.net']), '+525512345678'); assert.equal(telefono(['573045401875@s.whatsapp.net']), '+573045401875'); assert.equal(telefono(['7193181918337181@lid']), '');
  const s = await abrir(t), ana = await s.entrar('ana', { nombre: '@7193181918337181', tel: '+525512345678' }), beto = await s.entrar('beto', { nombre: '', tel: '' }), a = await ana.conectar(), b = await beto.conectar(); assert.deepEqual([a.hola.n, a.hola.sin, b.hola.n], ['+525512345678', 1, 'Sin nombre']);
  a.manda({ t: 'nombre', n: '+52 55 0000 1111' }); assert.match((await a.espera(x => x.t === 'no')).x, /no se puede usar/); a.manda({ t: 'nombre', n: 'Anita' }); assert.ok((await b.espera(x => x.t === 'gente' && Object.values(x.l).some(g => g.n === 'Anita')))); assert.doesNotMatch(JSON.stringify(b.llegan), /tel/);
});

const autor = async (q, x, y, c = [0, 1, 2, 3], radio = 2) => { q.manda({ t: 'autor', r: 1, x, y, radio, c }); return (await q.espera(m => m.t === 'autor')).a; };
test('se sabe quién hizo cada trazo, también tras deshacer, borrar, quedar fijo y reabrir', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), a = await ana.conectar(), b = await beto.conectar(); await a.pintar(linea(50, 100, 700, 100)); await b.pintar(linea(200, 40, 200, 160, { c: 3, col: '#0000ff' }));
  assert.deepEqual([(await autor(b, 100, 100)).n, (await autor(b, 600, 100)).n, (await autor(a, 200, 100)).n, (await autor(a, 200, 100, [1])).n], ['ana', 'ana', 'beto', 'ana']); assert.equal(await autor(a, 400, 400), null); assert.equal((await autor(a, 100, 118, undefined, 12)).n, 'ana', 'tocando al lado'); assert.equal((await autor(a, 100, 100)).yo, true);
  await b.pintar(linea(300, 60, 300, 140, { col: '#00ff00' })); assert.equal((await autor(a, 300, 100)).n, 'beto'); b.manda({ t: 'des' }); await b.espera(x => x.t === 'rep'); assert.equal((await autor(a, 300, 100)).n, 'ana', 'vuelve a ser de Ana');
  await a.pintar(linea(350, 100, 400, 100, { m: 'borrar', t: 40 })); assert.equal(await autor(a, 375, 100), null); for (let i = 0; i < 64; i++) { const c = i % 2 ? a : b; if ((await c.pintar(linea(20, 200 + i * 4, 40, 200 + i * 4, { t: 2 }))).t === 'no') { await new Promise(z => setTimeout(z, 300)); i--; } } await new Promise(z => setTimeout(z, 400)); b.manda({ t: 'des' }); await b.espera(x => x.t === 'rep');
  assert.equal((await autor(a, 30, 200)).n, 'beto'); assert.equal((await autor(a, 30, 204)).n, 'ana'); assert.equal((await autor(a, 100, 100)).n, 'ana');
  s.cerrar(); const s2 = await abrir(t, s.carpeta), eva = await (await s2.entrar('eva')).conectar(); assert.deepEqual([(await autor(eva, 100, 100)).n, (await autor(eva, 200, 100)).n, (await autor(eva, 30, 200)).n], ['ana', 'beto', 'beto']);
});

test('la dueña oculta los dibujos de alguien: vuelve lo de debajo, y se puede mostrar otra vez', async t => {
  let ahora = Date.now() - 30 * HORA; const s = await abrir(t, undefined, { ahora: () => ahora }), jefa = await s.entrar('jefa', { duena: true, tel: '+525500000001' }), ana = await s.entrar('ana'), malo = await s.entrar('malo', { tel: '+525500000002' }), owner = await s.entrar('owner', { staff: true }), j = await jefa.conectar(), a = await ana.conectar(), m = await malo.conectar(), o = await owner.conectar();
  const poner = async () => { await s.L.guardar(); for (const f of fs.readdirSync(path.join(s.carpeta, 'cuadros'))) fs.utimesSync(path.join(s.carpeta, 'cuadros', f), ahora / 1000, ahora / 1000); }, tapar = async (si, q = j) => { q.manda({ t: 'ocultar', u: 'malo', si }); return (await q.espera(x => x.t === 'aviso')).x; };
  await a.pintar(linea(50, 100, 700, 100, { col: '#00ff00' })); await poner(); ahora += 5 * HORA; await m.pintar(linea(50, 100, 300, 100, { t: 60, op: 0.6 })); await m.pintar(linea(50, 400, 300, 400)); await poner(); ahora += 5 * HORA; // lo viejo ya está en disco
  s.cerrar(); const s2 = await abrir(t, s.carpeta, { ahora: () => ahora }), de = q => ({ pedir: ruta => fetch(`http://${s2.base}/${ruta}`, { headers: { Cookie: q.galleta } }) }), J = de(jefa), con = async (u, d) => (await s2.entrar(u, d)).conectar(), j2 = await con('jefa', { duena: true }), a2 = await con('ana'), m2 = await con('malo'), o2 = await con('owner', { staff: true });
  await m2.pintar(linea(500, 60, 500, 140, { t: 30 })); await a2.pintar(linea(480, 130, 520, 130, { col: '#0000ff', t: 6 })); const antes = [await color(J, 100, 100), await color(J, 100, 400), await color(J, 500, 100), await color(J, 500, 130)]; assert.equal(antes[1], '255,0,0,255');
  for (const q of [a2, o2, m2]) { q.manda({ t: 'ocultar', u: 'malo', si: true }); q.manda({ t: 'personas' }); } assert.equal((await autor(o2, 100, 400)).n, 'malo'); assert.equal(await color(J, 100, 400), '255,0,0,255', 'nadie más puede'); assert.ok(![...a2.llegan, ...o2.llegan, ...m2.llegan].some(x => x.t === 'personas' || JSON.stringify(x).includes('+5255')));
  assert.match(await tapar(true, j2), /Oculté/); assert.deepEqual([await color(J, 100, 100), await color(J, 100, 400), await color(J, 500, 100), await color(J, 500, 130)], ['0,255,0,255', '0,0,0,0', '0,255,0,255', '0,0,255,255']); assert.equal((await autor(j2, 100, 100)).n, 'ana');
  const p = (await j2.espera(x => x.t === 'personas')).l.find(x => x.u === 'malo'); assert.ok(p.oc); assert.equal(p.tel, '+525500000002');
  await a2.pintar(linea(200, 380, 200, 420, { col: '#0000ff' })); assert.match(await tapar(false, j2), /otra vez/); assert.deepEqual([await color(J, 100, 100), await color(J, 100, 400), await color(J, 500, 100), await color(J, 500, 130), await color(J, 200, 400)], [...antes, '0,0,255,255'], 'vuelve igual, y lo pintado después se respeta'); assert.equal((await autor(j2, 100, 400)).n, 'malo');
  j2.manda({ t: 'vetar', u: 'jefa', si: true }); const ido = new Promise(r => o2.w.on('close', r)); j2.manda({ t: 'vetar', u: 'owner', si: true }); assert.equal(await ido, 4003); assert.equal(s2.L.gente.jefa.no, undefined);
});

test('la foto de perfil solo la ve quien ha entrado', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), a = await ana.conectar(); assert.equal((await ana.pedir('p/ana')).status, 404); s.L.ponerFoto('ana', Buffer.from('RIFFxxxxWEBP')); assert.ok((await a.espera(x => x.t === 'gente' && Object.values(x.l)[0].f))); assert.equal((await ana.pedir('p/ana')).status, 200); assert.equal((await fetch(`http://${s.base}/p/ana`)).status, 401); assert.equal((await ana.pedir('p/constructor')).status, 404); s.L.ponerFoto('ana', null); assert.equal((await ana.pedir('p/ana')).status, 404);
});

test('capas libres: cada quien las suya, con nombre, orden, copia, combinar y papelera', async t => {
  let ahora = Date.now(); const s = await abrir(t, undefined, { ahora: () => ahora }), ana = await s.entrar('ana'), beto = await s.entrar('beto'), jefa = await s.entrar('jefa', { duena: true }), a = await ana.conectar(), b = await beto.conectar(), j = await jefa.conectar();
  assert.deepEqual(a.hola.capas.map(c => [c.id, c.n, c.u]), [[0, 'Fondo', ''], [1, 'Color', ''], [2, 'Sombras y luces', ''], [3, 'Líneas', ''], [4, 'Capa 1', 'ana']], 'al entrar recibe la suya');
  await new Promise(z => setTimeout(z, 100)); // que lleguen los avisos de quienes acaban de entrar
  const pide = async (q, x) => { q.llegan.length = 0; q.manda({ t: 'capa', ...x }); return q.espera(m => m.t === 'capas' || m.t === 'no' || m.t === 'papelera'); }, orden = r => r.l.map(c => c.n);
  let r = await pide(a, { a: 'nueva', sobre: 1 }); const A = r.id; assert.deepEqual(orden(r), ['Fondo', 'Color', 'Capa 2', 'Sombras y luces', 'Líneas', 'Capa 1', 'Capa 1', 'Capa 1']); assert.equal((await pide(a, { a: 'poner', id: A, n: ' Mi  gato <b>\u202e' })).l.find(c => c.id === A).n, 'Mi gato b');
  assert.equal((await a.pintar(linea(50, 100, 400, 100, { c: A }))).t, 'si'); assert.match((await b.pintar(linea(50, 100, 400, 100, { c: A }))).x, /no puedes pintar/); assert.match((await b.pintar(linea(50, 100, 400, 100, { c: 999 }))).x, /no puedes pintar/);
  for (const x of [{ a: 'poner', id: A, n: 'mía' }, { a: 'borrar', id: A }, { a: 'vaciar', id: A }, { a: 'mover', id: A, junto: 0 }, { a: 'combinar', id: A }, { a: 'duplicar', id: A }, { a: 'borrar', id: 1 }, { a: 'poner', id: 3, n: 'x' }]) assert.equal((await pide(b, x)).x, 'Esa capa no es tuya.'); assert.equal((await pide(a, { a: 'nueva', comun: 1 })).l.at(-1).u, 'ana');
  await pide(a, { a: 'borrar', id: (await pide(a, { a: 'nueva' })).id }); assert.deepEqual(orden(await pide(j, { a: 'poner', id: 3, n: 'Tinta' })).includes('Tinta'), true); assert.equal((await pide(j, { a: 'nueva', comun: 1, n: 'Cielo' })).l.at(-1).u, 'jefa', 'las nuevas siempre son personales'); r = await pide(j, { a: 'duplicar', id: 1 }); assert.equal(r.l.find(c => c.id === r.id).u, 'jefa'); await pide(j, { a: 'borrar', id: r.id });
  await pide(a, { a: 'poner', id: A, ab: 1 }); assert.equal((await b.pintar(linea(50, 200, 400, 200, { c: A, col: '#0000ff' }))).t, 'si', 'abierta a todos'); await pide(a, { a: 'poner', id: A, ab: 0 }); assert.equal((await b.pintar(linea(50, 200, 400, 200, { c: A }))).t, 'no');
  // Lo que se ve de lejos respeta el orden, la opacidad y el recorte
  const mini = async (x, y) => { const c = createCanvas(512, 512), k = c.getContext('2d'); k.drawImage(await loadImage(Buffer.from(await (await ana.pedir('m/1/0/0')).arrayBuffer())), 0, 0); return [...k.getImageData(x / 2, y / 2, 1, 1).data].slice(0, 3).map(v => Math.round(v / 32) * 32).join(); };
  r = await pide(a, { a: 'nueva', sobre: A }); const B = r.id; await a.pintar(linea(200, 60, 200, 300, { c: B, col: '#00ff00', t: 40 })); assert.equal(await mini(200, 100), '0,256,0'); assert.equal(await mini(200, 150), '0,256,0'); await pide(a, { a: 'poner', id: B, clip: 1 }); assert.equal(await mini(200, 150), '256,256,256', 'recortada'); assert.equal(await mini(200, 100), '0,256,0'); await pide(a, { a: 'poner', id: B, op: 0.5 }); assert.equal(await mini(200, 100), '128,128,0');
  await pide(a, { a: 'mover', id: B, junto: A, arriba: 0 }); assert.equal(await mini(200, 100), '256,0,0', 'debajo'); await pide(a, { a: 'mover', id: B, junto: A, arriba: 1 });
  // Copiar, combinar, y todo sigue teniendo autor
  r = await pide(a, { a: 'duplicar', id: B }); const D = r.id; assert.match(r.l.find(c => c.id === D).n, /copia/); assert.equal(await color(ana, 200, 150, D), '0,255,0,255'); assert.equal((await autor(b, 200, 280, [D])).n, 'ana'); await pide(a, { a: 'borrar', id: D });
  r = await pide(a, { a: 'combinar', id: B }); assert.equal(r.id, A); assert.ok(!r.l.some(c => c.id === B)); assert.equal(await color(ana, 200, 150, A), '0,0,0,0', 'con su recorte'); assert.match(await color(ana, 200, 100, A), /^12[5-9],12[5-9],0,255$/); assert.equal((await autor(a, 300, 200, [A])).n, 'beto');
  assert.equal(await color(ana, 200, 150, B), '0,255,0,255'); const p = await pide(a, { a: 'papelera' }); assert.ok(p.l.some(c => c.id === B)); assert.deepEqual((await pide(b, { a: 'papelera' })).l, []); assert.ok((await pide(a, { a: 'recuperar', id: B })).l.some(c => c.id === B)); assert.equal((await pide(b, { a: 'recuperar', id: D })).l.some(c => c.id === D), false);
  r = await pide(a, { a: 'vaciar', id: A }); const E = r.id; assert.equal(r.l.find(c => c.id === E).n, 'Mi gato b'); assert.equal(await color(ana, 300, 200, E), '0,0,0,0');
  let k; for (let i = 0; i < 25; i++) { k = await pide(a, { a: 'nueva' }); if (k.t === 'no' && /rápido/.test(k.x)) { ahora += 60000; i--; } else if (k.t === 'no') break; } assert.match(k.x, /hasta 20/);
  s.cerrar(); const s2 = await abrir(t, s.carpeta, { ahora: () => ahora }), a2 = await (await s2.entrar('ana')).conectar(); assert.ok(a2.hola.capas.some(c => c.n === 'Mi gato b' && c.id === E)); assert.ok(fs.readdirSync(path.join(s.carpeta, 'cuadros')).some(f => f.startsWith(`${D}_`))); s2.cerrar(); ahora += 8 * 24 * HORA; await abrir(t, s.carpeta, { ahora: () => ahora }); assert.ok(!fs.readdirSync(path.join(s.carpeta, 'cuadros')).some(f => f.startsWith(`${D}_`)), 'a los siete días se borra');
});

test('copias: una cada madrugada, siete guardadas, y se recupera el lienzo entero de un día', async t => {
  let ahora = Date.UTC(2027, 0, 10, 18); const s = await abrir(t, undefined, { ahora: () => ahora }), jefa = await s.entrar('jefa', { duena: true }), malo = await s.entrar('malo'), j = await jefa.conectar(), m = await malo.conectar();
  await s.L.copiaDelDia(); assert.equal(s.L.copias().length, 0, 'vacío no se copia'); await j.pintar(linea(50, 100, 700, 100, { col: '#00ff00' })); j.manda({ t: 'capa', a: 'nueva', n: 'Cielo' }); const capa = (await j.espera(x => x.t === 'capas' && x.id !== undefined)).id; await j.pintar(linea(50, 300, 400, 300, { c: capa, col: '#0000ff' }));
  await s.L.copiaDelDia(); await s.L.copiaDelDia(); const [buena] = s.L.copias(); assert.equal(s.L.copias().length, 1); assert.equal(buena.tipo, 'dia'); assert.equal(buena.t, ahora);
  // El saboteador tapa lo bueno y pinta en un sitio nuevo; además desaparece la capa
  ahora += 24 * HORA; await m.pintar(linea(50, 100, 700, 100, { t: 80 })); await m.pintar(linea(2000, 2000, 2100, 2000)); j.manda({ t: 'capa', a: 'borrar', id: capa }); await s.L.copiaDelDia(); assert.equal(await color(jefa, 200, 100), '255,0,0,255');
  for (const x of [{ t: 'copias' }, { t: 'copiar' }, { t: 'recuperarcopia', id: buena.id }, { t: 'enviarcopia' }]) m.manda(x); await m.pintar(linea(2000, 2200, 2100, 2200)); assert.ok(!m.llegan.some(x => x.t === 'copias')); assert.equal(await color(jefa, 200, 100), '255,0,0,255', 'solo la dueña');
  j.manda({ t: 'recuperarcopia', id: '../cuadros' }); assert.match((await j.espera(x => x.t === 'no')).x, /ya no está/);
  ahora += 60e3; m.llegan.length = 0; j.llegan.length = 0; j.manda({ t: 'recuperarcopia', id: buena.id }); assert.match((await j.espera(x => x.t === 'aviso')).x, /Listo/); const h = await m.espera(x => x.t === 'hola'); assert.ok(h.capas.some(c => c.id === capa)); assert.ok(!Object.keys(h.ver).some(k => k.startsWith('1/3/')));
  assert.deepEqual([await color(jefa, 200, 100), await color(jefa, 200, 300, capa), await color(jefa, 2050, 2000)], ['0,255,0,255', '0,0,255,255', '0,0,0,0']); assert.equal((await autor(j, 200, 100)).n, 'jefa'); const mini = await (await jefa.pedir('m/1/1/1')).arrayBuffer(); assert.equal(mini.byteLength, 0);
  await m.pintar(linea(50, 400, 400, 400)); assert.equal(await color(jefa, 200, 400), '255,0,0,255', 'se sigue pintando');
  const previa = s.L.copias().find(c => c.tipo === 'antes'); ahora += 60e3; j.manda({ t: 'recuperarcopia', id: previa.id }); await j.espera(x => x.t === 'aviso'); assert.deepEqual([await color(jefa, 200, 100), await color(jefa, 2050, 2000), await color(jefa, 200, 400)], ['255,0,0,255', '255,0,0,255', '0,0,0,0'], 'y se puede volver');
  for (let i = 0; i < 9; i++) { ahora += 24 * HORA; await s.L.copiaDelDia(); } assert.equal(s.L.copias().filter(c => c.tipo === 'dia').length, 7); const q = await s.L.empaquetarCopia(); assert.ok(q.peso > 1000);
  // La que se manda por WhatsApp sirve en un servidor nuevo, donde los números de autor son otros
  const s2 = await abrir(t, undefined, { ahora: () => ahora }), otra = await s2.entrar('otra', { duena: true }), o = await otra.conectar(); await o.pintar(linea(50, 100, 60, 100)); require('node:child_process').execFileSync('tar', ['-xf', q.tar, '-C', path.join(s2.carpeta, 'copias')]);
  assert.equal(fs.readFileSync(q.foto).readUInt16BE(0), 0xffd8); assert.doesNotMatch(require('node:child_process').execFileSync('tar', ['-tf', q.tar], { encoding: 'utf8' }), /gente|sesiones/); ahora += 60e3; o.manda({ t: 'recuperarcopia', id: q.id }); assert.match((await o.espera(x => x.t === 'aviso' || x.t === 'no')).x, /Listo/); assert.equal(await color(otra, 200, 100), '255,0,0,255'); assert.equal((await autor(o, 200, 100)).n, 'malo');
});

test('la copia semanal va al teléfono de la dueña, una vez por semana', async t => {
  const Dominio = require('../lib/dominio'), Lienzo = require('../lib/lienzo'), U = require('../lib/utils'); t.after(() => Lienzo.cerrar()); assert.match(await Lienzo.enviarCopia(), /no está conectado/);
  t.mock.method(Dominio, 'activo', () => true); t.mock.method(Dominio, 'direccion', () => 'https://lienzo.prueba/'); t.mock.method(Dominio, 'servir', () => ({ url: 'https://lienzo.prueba/', cerrar() {} })); t.mock.method(U, 'listarPrincipal', () => ['7193181918337181', '5215500000001']); const enviados = [];
  Lienzo.preparar(() => ({ onWhatsApp: async n => (n.startsWith('719') ? [] : [{ exists: true, jid: `${n}@s.whatsapp.net` }]), sendMessage: async (jid, m) => { enviados.push({ jid, ...m, bytes: m.document && fs.statSync(m.document.url).size }); } }));
  fs.mkdirSync(path.join(U.DATA_DIR, 'lienzo'), { recursive: true }); const s = await abrir(t, path.join(U.DATA_DIR, 'lienzo')), ana = await (await s.entrar('ana')).conectar(); await ana.pintar(linea(50, 100, 700, 100)); s.cerrar(); assert.equal(await Lienzo.iniciar(), true);
  await Lienzo.semanal(); assert.deepEqual(enviados.map(m => [m.jid, !!m.image, m.fileName?.replace(/\d/g, '0')]), [['5215500000001@s.whatsapp.net', true, undefined], ['5215500000001@s.whatsapp.net', false, 'lienzo-0000-00-00.tar']]); assert.ok(enviados[1].bytes > 1000); assert.ok(!fs.existsSync(enviados[1].document.url), 'no se queda ocupando sitio');
  const antes = enviados.length, dichos = [], corre = args => require('../plugins/lienzo').run({ sock: { sendMessage: async (jid, m, o) => { enviados.push({ jid, ...m, o }); } }, msg: { key: 1 }, groupJid: 'x@g.us', senderJid: 'y@lid', args, reply: async m => { dichos.push(m.text); } }); await corre(['status']); assert.deepEqual(dichos, []); const { jid, image, document, caption } = enviados.splice(antes)[0]; assert.equal(jid, 'x@g.us'); assert.equal(document, undefined); const foto = await loadImage(image); assert.deepEqual([foto.width, foto.height], [2048, 2048]); const px = createCanvas(2048, 2048).getContext('2d'); px.drawImage(foto, 0, 0); assert.ok(px.getImageData(40, 12, 1, 1).data[1] < 160, 'se ve lo pintado'); assert.match(caption, /Último trazo: hace un momento, de \*ana\*\n👥 Dentro ahora: nadie/);
  assert.equal(await Lienzo.semanal(), undefined, 'ya se mandó esta semana'); assert.match(await Lienzo.enviarCopia(), /a tu privado/, 'a mano, cuando quiera'); assert.equal(enviados.length, 4);
});

test('se guarda solo, aunque antes haya pasado un rato sin que nadie pinte', async t => {
  const s = await abrir(t, undefined, { guardarCada: 40 }), ana = await (await s.entrar('ana')).conectar(), hay = () => fs.readdirSync(path.join(s.carpeta, 'cuadros')).filter(f => f.endsWith('.png')).length; await new Promise(z => setTimeout(z, 200));
  for (const [x, n] of [[50, 1], [600, 2]]) { await ana.pintar(linea(x, 100, x + 90, 100)); for (let i = 0; i < 40 && hay() < n; i++) await new Promise(z => setTimeout(z, 50)); assert.equal(hay(), n); await new Promise(z => setTimeout(z, 200)); }
});

test('una imagen en varios trozos se deshace y se rehace de una vez', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), a = await ana.conectar(), b = await beto.conectar(), c = createCanvas(300, 300), k = c.getContext('2d'); k.fillStyle = '#00aa00'; k.fillRect(0, 0, 300, 300);
  await a.pintar(linea(10, 700, 300, 700)); for (const x of [0, 600, 1200]) assert.equal((await a.imagen({ h: 'img', c: 1, op: 1, gr: 77, partes: [{ x, y: 0, w: 300, h: 300 }] }, [c])).t, 'si'); assert.equal((await b.imagen({ h: 'img', c: 1, op: 1, gr: 77, partes: [{ x: 1800, y: 0, w: 300, h: 300 }] }, [c])).t, 'si');
  const ve = async () => Promise.all([100, 700, 1300, 1900].map(async x => (await color(ana, x, 100)) === '0,170,0,255')); a.manda({ t: 'des' }); await a.espera(x => x.t === 'rep'); assert.deepEqual(await ve(), [false, false, false, true], 'la de otra persona se queda'); assert.equal(await color(ana, 100, 700), '255,0,0,255');
  a.manda({ t: 'reh' }); await a.espera(x => x.t === 'rep'); assert.deepEqual(await ve(), [true, true, true, true]);
});

test('actualizar sin echar a nadie: avisa, no pierde trazos, y la misma sesión sigue sirviendo', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), a = await ana.conectar(), vieja = new WebSocket(`ws://${s.base}/vivo?v=${a.hola.v}`, { headers: { Cookie: ana.galleta, Origin: `http://${s.base}` } }); await new Promise(z => vieja.on('open', z)); assert.match(a.hola.v, /^[0-9a-f]{12}$/); assert.ok((await (await fetch(`http://${s.base}/`)).text()).includes(`data-v="${a.hola.v}"`));
  const listo = s.L.prepararReinicio(300); await a.espera(x => x.t === 'actualizar'); assert.equal((await a.pintar(linea(50, 100, 400, 100))).t, 'si', 'lo que iba a medias entra'); await listo; assert.ok(fs.existsSync(path.join(s.carpeta, 'cuadros', '1_0_0.png')), 'ya está en disco'); assert.match((await a.pintar(linea(50, 200, 400, 200))).x, /actualizando/);
  s.cerrar(); const s2 = await abrir(t, s.carpeta), q = await fetch(`http://${s2.base}/c/1/0/0`, { headers: { Cookie: ana.galleta } }); assert.equal(q.status, 200, 'sin pedir otro enlace');
});

test('chat: llega a todos, se guarda, y cada quien borra lo suyo salvo el staff', async t => {
  let ahora = Date.now(); const s = await abrir(t, undefined, { ahora: () => ahora }), ana = await s.entrar('ana', { tel: '+525500000009' }), a = await ana.conectar(), b = await (await s.entrar('beto')).conectar(), j = await (await s.entrar('jefa', { duena: true })).conectar(); assert.deepEqual(a.hola.chat, []);
  a.manda({ t: 'chat', x: '  Hola \u202e<b>a todos</b>  ', en: [50, 60.4] }); const m = (await b.espera(x => x.t === 'chat')).m; assert.deepEqual([m.n, m.x, m.en], ['ana', 'Hola <b>a todos</b>', [50, 60]]); assert.doesNotMatch(JSON.stringify(m), /5255/); await a.espera(x => x.t === 'chat');
  a.manda({ t: 'chat', x: '   ' }); a.manda({ t: 'chat', x: 'x'.repeat(900), en: ['a', 1] }); const largo = (await b.espera(x => x.t === 'chat')).m; assert.deepEqual([largo.x.length, largo.en], [300, undefined]);
  b.manda({ t: 'chatfuera', id: m.id }); b.manda({ t: 'chat', x: 'mío' }); const suyo = (await a.espera(x => x.t === 'chat' && x.m.x === 'mío')).m; b.manda({ t: 'chatfuera', id: suyo.id }); assert.deepEqual((await a.espera(x => x.t === 'chatfuera')).ids, [suyo.id], 'el de Ana no se borró'); j.manda({ t: 'chatfuera', id: largo.id }); assert.deepEqual((await a.espera(x => x.t === 'chatfuera')).ids, [largo.id]);
  for (let i = 0; i < 12; i++) b.manda({ t: 'chat', x: `spam ${i}` }); assert.match((await b.espera(x => x.t === 'aviso')).x, /muy rápido/); s.cerrar(); const s2 = await abrir(t, s.carpeta, { ahora: () => ahora }), j2 = await (await s2.entrar('jefa', { duena: true })).conectar(); assert.equal(j2.hola.chat[0].x, 'Hola <b>a todos</b>'); assert.ok(j2.hola.chat.some(x => x.u === 'beto'));
  j2.manda({ t: 'vetar', u: 'beto', si: true }); await j2.espera(x => x.t === 'chatfuera'); assert.ok(!(await (await s2.entrar('eva')).conectar()).hola.chat.some(x => x.u === 'beto'), 'al banear se van sus mensajes');
});

test('capa privada: solo la ve la dueña, y a los demás no les llega ni que existe', async t => {
  const s = await abrir(t), jefa = await s.entrar('jefa', { duena: true }), ana = await s.entrar('ana'), staff = await s.entrar('staff', { staff: true }), j = await jefa.conectar(), a = await ana.conectar(), o = await staff.conectar(), pide = async (q, x) => { q.manda({ t: 'capa', ...x }); return q.espera(m => m.t === 'capas' && m.id !== undefined); }, P = (await pide(j, { a: 'nueva', priv: 1, n: 'Secreto' })).id;
  j.manda({ t: 'vivo', i: 1, o: { ...linea(0, 0, 1, 1, { c: P }), pts: [] }, pts: [50, 100, 1] }); assert.equal((await j.pintar(linea(50, 100, 400, 100, { c: P }))).t, 'si'); j.manda({ t: 'vivo', pts: [], fin: 1 }); await j.pintar(linea(50, 300, 400, 300, { c: P })); j.manda({ t: 'des' }); await j.espera(x => x.t === 'rep'); const D = (await pide(j, { a: 'duplicar', id: P })).id; await s.L.guardar(); await new Promise(z => setTimeout(z, 1700));
  assert.equal(await color(jefa, 200, 100, P), '255,0,0,255'); for (const q of [ana, staff]) for (const id of [P, D]) assert.equal((await q.pedir(`c/${id}/0/0`)).status, 404); assert.equal(await autor(a, 200, 100, [P, D]), null); assert.equal((await autor(j, 200, 100, [P])).n, 'jefa');
  const mini = createCanvas(512, 512).getContext('2d'), b = Buffer.from(await (await ana.pedir('m/1/0/0')).arrayBuffer()); if (b.length) { mini.drawImage(await loadImage(b), 0, 0); assert.notEqual([...mini.getImageData(100, 50, 1, 1).data].join(), '255,0,0,255'); }
  o.manda({ t: 'quien', x: 100, y: 100 }); assert.deepEqual((await o.espera(x => x.t === 'quien')).l, []); const nuevo = await ana.conectar(); for (const l of [a.llegan, o.llegan, [nuevo.hola]]) { const v = JSON.stringify(l); assert.doesNotMatch(v, /Secreto|priv/); assert.ok(!new RegExp(`"(${P}|${D})/`).test(v), 'ni sus cuadros'); assert.ok(!l.some(x => x.t === 'op' || x.t === 'vivo')); }
  assert.equal((await a.pintar(linea(50, 100, 60, 100, { c: P }))).t, 'no'); a.manda({ t: 'capa', a: 'poner', id: P, priv: 0 }); await a.espera(x => x.t === 'no'); assert.equal((await pide(a, { a: 'nueva', priv: 1 })).l.at(-1).priv, undefined, 'los demás no pueden crearlas'); const A = (await pide(o, { a: 'nueva' })).id; o.manda({ t: 'capa', a: 'poner', id: A, priv: 1 }); await o.espera(x => x.t === 'capas'); assert.equal((await ana.pedir('c/1/0/0')).status, 404);
  j.manda({ t: 'capa', a: 'poner', id: P, priv: 0 }); await a.espera(x => x.t === 'capas' && x.l.some(c => c.n === 'Secreto')); await a.espera(x => x.t === 'ver' && x.k[`${P}/0/0`]); assert.equal(await color(ana, 200, 100, P), '255,0,0,255', 'si deja de ser privada, se ve');
});

test('capa privada: las imágenes tampoco salen, ni al reiniciar ni al recuperar una copia', async t => {
  const s = await abrir(t), jefa = await s.entrar('jefa', { duena: true }), staff = await s.entrar('staff', { staff: true }), j = await jefa.conectar(), o = await staff.conectar(), P = (j.manda({ t: 'capa', a: 'nueva', priv: 1, n: 'Secreto' }), await j.espera(m => m.t === 'capas' && m.id !== undefined)).id;
  const c = createCanvas(1100, 400), k = c.getContext('2d'); k.fillStyle = '#00aa00'; k.fillRect(0, 0, 1100, 400); for (const x of [0, 2048]) assert.equal((await j.imagen({ h: 'img', c: P, op: 1, gr: 9, partes: [{ x, y: 0, w: 1100, h: 400 }] }, [c])).t, 'si');
  const nada = async (srv, q, cx) => { for (const x of [0, 1, 4]) assert.equal((await q.pedir(`c/${P}/${x}/0`)).status, 404); assert.doesNotMatch(JSON.stringify(cx.hola), new RegExp(`Secreto|"${P}/`)); const r = await q.pedir('m/1/0/0'); if (r.status === 200) { const b = Buffer.from(await r.arrayBuffer()); if (b.length) { const m = createCanvas(512, 512).getContext('2d'); m.drawImage(await loadImage(b), 0, 0); assert.notEqual([...m.getImageData(100, 50, 1, 1).data].slice(0, 3).join(), '0,170,0'); } } };
  await s.L.guardar(); await new Promise(z => setTimeout(z, 1200)); assert.equal(await color(jefa, 200, 100, P), '0,170,0,255'); await nada(s, staff, await staff.conectar()); assert.ok(!o.llegan.some(m => m.t === 'op' || m.t === 'vivo' || JSON.stringify(m).includes(`"${P}/`)));
  j.manda({ t: 'copiar' }); const lista = await j.espera(m => m.t === 'copias' && m.l?.length); o.llegan.length = 0; j.manda({ t: 'recuperarcopia', id: lista.l[0].id }); const otra = await o.espera(m => m.t === 'hola'); await nada(s, staff, { hola: otra }); assert.equal(await color(jefa, 200, 100, P), '0,170,0,255');
  s.cerrar(); const s2 = await abrir(t, s.carpeta), st = { ...staff, pedir: r => fetch(`http://${s2.base}/${r}`, { headers: { Cookie: staff.galleta } }) }; await nada(s2, st, await (await s2.entrar('otra', { staff: true })).conectar());
});

test('la página anterior se recarga sola al parar de pintar; la nueva no', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), abre = v => new Promise((ok, mal) => { const w = new WebSocket(`ws://${s.base}/vivo${v}`, { headers: { Cookie: ana.galleta, Origin: `http://${s.base}` } }), l = []; w.on('message', d => l.push({ t: Date.now(), m: JSON.parse(d) })); w.on('open', () => ok({ w, l })); w.on('error', mal); });
  const vieja = await abre(''), nueva = await abre('?v=abc'), i = setInterval(() => vieja.w.send('{"t":"vista","v":[0,0,9,9],"z":1}'), 500); let paro; setTimeout(() => { clearInterval(i); paro = Date.now(); }, 3000); const recarga = l => l.find(x => x.m.t === 'quien'); for (let k = 0; k < 140 && !recarga(vieja.l); k++) await new Promise(z => setTimeout(z, 100));
  assert.ok(vieja.l.some(x => /recargar sola/.test(x.m.x))); assert.match(recarga(vieja.l).m.l[0].u, /refresh/); assert.ok(recarga(vieja.l).t - paro > 6500, 'espera a que pare'); assert.ok(!recarga(nueva.l) && !nueva.l.some(x => /recargar/.test(x.m.x || ''))); vieja.w.close(); nueva.w.close();
});

test('!lienzo status: sin números de teléfono ni lo que pinta la dueña en su capa privada', async t => {
  let ahora = Date.now(); const s = await abrir(t, undefined, { ahora: () => ahora }), jefa = await (await s.entrar('jefa', { duena: true })).conectar(), z = await (await s.entrar('z', { nombre: '', tel: '+525500000009' })).conectar(), ana = await (await s.entrar('ana')).conectar(); assert.equal((await s.L.comoVa()).foto, null);
  await z.pintar(linea(50, 100, 700, 100)); ahora += 5 * 60e3; await ana.pintar(linea(50, 300, 700, 300)); ahora += 60e3; jefa.manda({ t: 'capa', a: 'nueva', priv: 1 }); const P = (await jefa.espera(m => m.t === 'capas' && m.id !== undefined)).id; await jefa.pintar(linea(50, 600, 700, 600, { c: P })); const q = await s.L.comoVa(); assert.deepEqual(q.ultimos, [{ n: 'ana', hace: 60e3 }, { n: '', hace: 6 * 60e3 }]); assert.equal(q.dentro, 3); assert.doesNotMatch(JSON.stringify({ ...q, foto: 0 }), /5255/);
});

test('solo borra un trazo quien lo pintó; la dueña borra los de cualquiera', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), beto = await s.entrar('beto'), jefa = await s.entrar('jefa', { duena: true }), staff = await s.entrar('staff', { staff: true }), a = await ana.conectar(), b = await beto.conectar(), j = await jefa.conectar(), q = await staff.conectar(), en = x => color(ana, x, 100), R = '255,0,0,255', V = '0,255,0,255', N = '0,0,0,0';
  await a.pintar(linea(50, 100, 300, 100)); await b.pintar(linea(350, 100, 480, 100, { col: '#00ff00' })); const goma = (x, y, o) => linea(x, 100, y, 100, { m: 'borrar', t: 60, ...o });
  b.llegan.length = 0; const r = await b.pintar(goma(200, 420)); assert.equal(r.t, 'si'); assert.equal(r.av['1/0/0'], -1, 'la página se entera'); assert.deepEqual([await en(210), await en(290), await en(400), await en(470)], [R, R, N, V]); assert.equal((await autor(b, 210, 100)).n, 'ana');
  assert.equal((await b.pintar(goma(60, 200, { tot: 1 }))).t, 'si'); assert.equal((await q.pintar(goma(60, 200, { tot: 1 }))).t, 'si'); assert.equal(await en(100), R, 'nadie más puede usar el borrador de la dueña'); const c = createCanvas(300, 200), k = c.getContext('2d'); k.fillRect(0, 0, 300, 200); await b.imagen({ h: 'img', c: 1, op: 1, tot: 1, partes: [{ x: 0, y: 0, w: 300, h: 200, m: 'borrar' }] }, [c]); assert.equal(await en(100), R, 'ni con una selección');
  await j.pintar(goma(100, 130)); assert.equal(await en(115), R, 'su borrador normal tampoco toca lo ajeno'); await j.pintar(goma(100, 130, { tot: 1 })); assert.deepEqual([await en(115), await en(250)], [N, R]); j.manda({ t: 'des' }); await j.espera(x => x.t === 'rep'); assert.equal(await en(115), R); await a.pintar(goma(240, 260)); assert.deepEqual([await en(250), await en(200)], [N, R]);
  const mascara = async u => { const x = await u.pedir('a/1/0/0'); if (x.status !== 200) return x.status; const m = createCanvas(512, 512).getContext('2d'); m.drawImage(await loadImage(Buffer.from(await x.arrayBuffer())), 0, 0); return [150, 470, 250].map(z => m.getImageData(z, 100, 1, 1).data[3]); }; assert.deepEqual(await mascara(ana), [0, 255, 0]); assert.deepEqual(await mascara(beto), [255, 0, 0]);
  a.llegan.length = 0; b.manda({ t: 'vivo', i: 1, o: { ...goma(60, 200), pts: [] }, pts: [60, 100, 1] }); b.manda({ t: 'vivo', pts: [80, 100, 1] }); await b.pintar(linea(10, 400, 20, 400)); assert.ok(!a.llegan.some(x => x.t === 'vivo'), 'no parece que lo borre'); j.manda({ t: 'vivo', i: 1, o: { ...goma(60, 200, { tot: 1 }), pts: [] }, pts: [60, 100, 1] }); await a.espera(x => x.t === 'vivo');
  await s.L.guardar(); s.cerrar(); const s2 = await abrir(t, s.carpeta), b2 = await (await s2.entrar('beto')).conectar(), a2 = await s2.entrar('ana'); await b2.pintar(goma(60, 200)); assert.equal(await color(a2, 150, 100), R, 'también tras reabrir'); await b2.pintar(goma(440, 470)); assert.equal(await color(a2, 455, 100), N, 'y lo suyo lo sigue pudiendo borrar');
});

test('pintar encima de lo de otra persona y borrar no quita su dibujo: vuelve a aparecer', async t => {
  let ahora = Date.now(); const s = await abrir(t, undefined, { ahora: () => ahora }), ana = await s.entrar('ana'), beto = await s.entrar('beto'), eva = await s.entrar('eva'), jefa = await s.entrar('jefa', { duena: true }), a = await ana.conectar(), b = await beto.conectar(), e = await eva.conectar(), j = await jefa.conectar(), R = '255,0,0,255', V = '0,255,0,255', N = '0,0,0,0', en = (x, q = ana, y = 100) => color(q, x, y);
  await a.pintar(linea(50, 100, 450, 100)); const tapa = (x, y, o) => linea(x, 100, y, 100, { col: '#00ff00', t: 60, ...o }), goma = (x, y, o) => linea(x, 100, y, 100, { m: 'borrar', t: 80, ...o });
  await b.pintar(tapa(100, 200)); assert.deepEqual([await en(150), await en(150, ana, 120)], [V, V]); const mia = await beto.pedir('a/1/0/0'), im = await loadImage(Buffer.from(await mia.arrayBuffer())); assert.equal(im.height, 1024, 'la página sabe qué va a reaparecer'); const r = await b.pintar(goma(100, 200)); assert.equal(r.av['1/0/0'], -1); assert.deepEqual([await en(150), await en(150, ana, 120), (await autor(b, 150, 100)).n], [R, N, 'ana']); await b.pintar(goma(60, 440)); assert.equal(await en(150), R, 'ni insistiendo');
  b.manda({ t: 'des' }); await b.espera(x => x.t === 'rep'); b.manda({ t: 'des' }); await b.espera(x => x.t === 'rep'); assert.equal(await en(150), V, 'deshacer el borrado'); b.manda({ t: 'reh' }); await b.espera(x => x.t === 'rep'); assert.equal(await en(150), R);
  for (let i = 0; i < 3; i++) await b.pintar(tapa(250, 300)); await b.pintar(goma(250, 300, { op: 0.5 })); const medio = (await en(275)).split(',').map(Number); assert.ok(medio[3] === 255 && medio[0] > 90 && medio[1] > 90, `a medias se ven los dos: ${medio}`); for (let i = 0; i < 9; i++) await b.pintar(goma(250, 300, { op: 0.7 })); assert.equal(await en(275), R); assert.equal((await autor(b, 275, 100)).n, 'ana');
  // Tras quedar fijo, guardarse y reabrirse; y con varias capas de gente
  await b.pintar(tapa(330, 420)); await s.L.guardar(); s.cerrar(); const s2 = await abrir(t, s.carpeta, { ahora: () => ahora }), [a2, b2, e2, j2] = await Promise.all(['ana', 'beto', 'eva', ['jefa', { duena: true }]].map(async u => (await s2.entrar(...[u].flat())).conectar())), q2 = await s2.entrar('ana'); await b2.pintar(goma(330, 345)); assert.deepEqual([await color(q2, 345, 100), await color(q2, 410, 100)], [R, V], 'también tras reabrir');
  await e2.pintar(tapa(395, 415, { col: '#0000ff' })); await e2.pintar(goma(395, 415)); assert.equal(await color(q2, 405, 100), V, 'reaparece lo último que se tapó'); await j2.pintar(goma(380, 420, { tot: 1 })); await new Promise(z => setTimeout(z, 50)); assert.equal((await autor(j2, 310, 100)).n, 'ana');
  await j2.pintar(goma(380, 420, { tot: 1 })); await j2.pintar(goma(380, 420, { tot: 1 })); assert.equal(await color(q2, 410, 100), N, 'la dueña lo quita del todo');
  // Ocultar a quien tapaba devuelve lo de debajo, y lo tapado de quien está oculto no reaparece
  await b2.pintar(tapa(100, 200)); j2.manda({ t: 'ocultar', u: 'beto', si: true }); await j2.espera(x => x.t === 'aviso' && /Oculté/.test(x.x)); assert.equal(await color(q2, 150, 100), R); j2.manda({ t: 'ocultar', u: 'beto', si: false }); await j2.espera(x => x.t === 'aviso' && /se ven otra vez/.test(x.x)); assert.equal(await color(q2, 150, 100), V); await b2.pintar(goma(100, 200)); assert.equal(await color(q2, 150, 100), R, 'después de mostrarlo sigue sin poder quitar lo de Ana');
  await e2.pintar(tapa(210, 240)); j2.manda({ t: 'ocultar', u: 'ana', si: true }); await j2.espera(x => x.t === 'aviso' && /Oculté/.test(x.x)); await e2.pintar(goma(210, 240)); assert.equal(await color(q2, 225, 100), N);
});

const capasDe = (h, u) => h.capas.filter(c => c.u === u), borra = (x0, y0, x1, y1, c) => linea(x0, y0, x1, y1, { c, m: 'borrar', t: 40 });
test('un registro repetido se une: capas, autoría, veto y sesión pasan a la persona de siempre', async t => {
  const s = await abrir(t), ana = await s.entrar('ana'), doble = await s.entrar('doble'), a = await ana.conectar(), d = await doble.conectar(), C = capasDe(d.hola, 'doble')[0].id;
  await a.pintar(linea(50, 100, 400, 100)); await d.pintar(linea(50, 200, 400, 200)); await d.pintar(linea(50, 300, 400, 300, { c: C })); const otra = await (await s.entrar('eva')).conectar(); await otra.pintar(linea(50, 400, 400, 400));
  await s.L.unir('doble', 'ana'); await s.L.unir('doble', 'ana'); const h = await a.espera(m => m.t === 'hola'); assert.equal(h.v, '', 'la página se recarga'); assert.equal(capasDe(h, 'ana').length, 2); assert.ok(!s.L.gente.doble);
  assert.equal((await autor(a, 200, 200)).n, 'ana'); for (const [y, c] of [[200, 1], [300, C]]) { assert.equal((await a.pintar(borra(20, y, 440, y, c))).t, 'si'); assert.equal(await color(ana, 200, y, c), '0,0,0,0', 'borra lo que pintó con el otro registro'); } await a.pintar(borra(20, 400, 440, 400, 1)); assert.equal(await color(ana, 200, 400), '255,0,0,255', 'pero no lo de otra persona');
  assert.equal((await doble.conectar()).hola.u, 'ana', 'el aparato de antes sigue dentro'); const nueva = await (await s.entrar('nueva')).conectar(); await nueva.pintar(linea(600, 100, 900, 100)); assert.equal((await autor(a, 700, 100)).n, 'nueva', 'no se reutiliza su número');
  await d.w.close(); s.cerrar(); const s2 = await abrir(t, s.carpeta), a2 = await s2.entrar('ana'), b2 = await a2.conectar(); assert.equal(capasDe(b2.hola, 'ana').length, 2); await b2.pintar(linea(50, 500, 400, 500)); assert.equal((await autor(b2, 200, 500)).n, 'ana');
});
test('ocultar y mostrar alcanza a los dos registros de una persona, y el veto se conserva', async t => {
  const s = await abrir(t), jefa = await s.entrar('jefa', { duena: true }), j = await jefa.conectar(), x = await (await s.entrar('uno')).conectar(), y = await (await s.entrar('dos')).conectar(); await x.pintar(linea(50, 100, 400, 100)); await y.pintar(linea(50, 200, 400, 200));
  j.manda({ t: 'ocultar', u: 'dos', si: true }); await j.espera(m => m.t === 'aviso'); await s.L.unir('dos', 'uno'); assert.deepEqual([await color(jefa, 200, 100), await color(jefa, 200, 200)], ['0,0,0,0', '0,0,0,0']);
  j.manda({ t: 'ocultar', u: 'uno', si: false }); await j.espera(m => m.t === 'aviso'); assert.deepEqual([await color(jefa, 200, 100), await color(jefa, 200, 200)], ['255,0,0,255', '255,0,0,255']);
  await s.entrar('tres'); s.L.gente.tres.no = true; const fuera = new Promise(z => x.w.on('close', z)); await s.L.unir('tres', 'uno'); assert.equal(await fuera, 4003); assert.equal(s.L.gente.uno.no, true);
});
test('solo la dueña pasa lo de una persona a otra; la de antes empieza de cero', async t => {
  const s = await abrir(t), jefa = await s.entrar('jefa', { duena: true }), vieja = await s.entrar('vieja'), staff = await s.entrar('staff', { staff: true }), nueva = await s.entrar('nueva'), j = await jefa.conectar(), v = await vieja.conectar(), n = await nueva.conectar(), f = await staff.conectar(), C = capasDe(v.hola, 'vieja')[0].id; await v.pintar(linea(50, 100, 400, 100, { c: C })); await v.pintar(linea(50, 200, 400, 200));
  f.manda({ t: 'pasar', u: 'vieja', a: 'staff' }); n.manda({ t: 'pasar', u: 'vieja', a: 'nueva' }); await f.pintar(linea(900, 900, 950, 900)); assert.match((await n.pintar(linea(50, 100, 60, 100, { c: C }))).x, /no puedes pintar/);
  for (const m of [{ u: 'jefa', a: 'nueva' }, { u: 'vieja', a: 'vieja' }, { u: 'vieja', a: '__proto__' }]) { j.manda({ t: 'pasar', ...m }); assert.match((await j.espera(q => q.t === 'no')).x, /Elige/); }
  j.manda({ t: 'copiar' }); await j.espera(m => m.t === 'copias' && m.l?.length); const [copia] = s.L.copias(); j.manda({ t: 'pasar', u: 'vieja', a: 'nueva' }); assert.match((await j.espera(m => m.t === 'aviso' && /ahora es/.test(m.x))).x, /vieja ahora es de nueva/);
  assert.equal((await n.pintar(linea(50, 120, 400, 120, { c: C }))).t, 'si'); assert.match((await v.pintar(linea(50, 100, 60, 100, { c: C }))).x, /no puedes pintar/); await v.pintar(borra(20, 200, 440, 200, 1)); assert.equal(await color(jefa, 200, 200), '255,0,0,255'); await n.pintar(borra(20, 200, 440, 200, 1)); assert.equal(await color(jefa, 200, 200), '0,0,0,0');
  const h = (await vieja.conectar()).hola; assert.equal(capasDe(h, 'vieja').length, 1); assert.notEqual(capasDe(h, 'vieja')[0].id, C);
  j.manda({ t: 'recuperarcopia', id: copia.id }); await j.espera(m => m.t === 'aviso' && /Listo/.test(m.x)); assert.equal((await autor(j, 200, 200)).n, 'vieja', 'una copia de antes vuelve a como estaba');
});
test('el LID manda: cambiar de número no pierde nada, y un número reciclado no hereda capas', async t => {
  const Lienzo = require('../lib/lienzo'), U = require('../lib/utils'), F = 'lienzoPersonas.json', antes = U.loadJSON(F, {}); t.after(() => U.saveJSON(F, antes)); U.saveJSON(F, {}); const tel = n => `${n}@s.whatsapp.net`, id = async (...j) => (await Lienzo.identificar(j)).id;
  const ana = await id('70001@lid', tel(34600000001)); assert.equal(await id('70001@lid', tel(34600000002)), ana, 'cambió de número'); assert.deepEqual(U.loadJSON(F, {})[ana].ids, ['70001@lid', tel(34600000002)]);
  const eva = await id('70002@lid', tel(34600000002)); assert.notEqual(eva, ana, 'otra cuenta con ese número'); assert.equal(await id('70001@lid'), ana); assert.equal(await id(tel(34600000002)), eva);
  const n = await id(tel(5215500000009)), l = await id('70003@lid'); assert.notEqual(n, l); assert.equal(await id('70003@lid', tel(525500000009)), l, 'eran la misma'); const p = U.loadJSON(F, {}); assert.deepEqual(p[l].une, [n]); assert.ok(!p[n]);
  // En otro servidor, con la lista que va dentro de la copia
  U.saveJSON(F, {}); const otra = await id('70001@lid'); Lienzo.recuperarDuenos({ ...p, 'x"y': { ids: ['1@lid'] }, abcdefabcdefabcd: { ids: ['<b>'] } }); const q = U.loadJSON(F, {}); assert.equal(await id('70002@lid'), eva, 'recupera su registro'); assert.deepEqual(q[otra].une, [ana], 'ya había entrado: se une'); assert.equal(Object.keys(q).length, 3); Lienzo.recuperarDuenos(p); assert.deepEqual(U.loadJSON(F, {})[otra].une, [ana]);
});
test('las copias llevan la lista de dueños y al recuperar se devuelve al bot', async t => {
  let vuelta; const lista = { a: { ids: ['1@lid'] } }, s = await abrir(t, undefined, { duenos: () => lista, alRecuperar: d => { vuelta = d; } }), jefa = await s.entrar('jefa', { duena: true }), j = await jefa.conectar(); await j.pintar(linea(50, 100, 400, 100)); j.manda({ t: 'copiar' }); await j.espera(m => m.t === 'copias' && m.l?.length);
  j.manda({ t: 'recuperarcopia', id: s.L.copias()[0].id }); await j.espera(m => m.t === 'aviso' && /Listo/.test(m.x)); assert.deepEqual(vuelta, lista); assert.ok(!j.llegan.some(m => JSON.stringify(m).includes('@lid')), 'a la página no llega');
});
test('la dueña borra todos los dibujos de alguien: vuelve lo de debajo, no se puede mostrar y queda una copia', async t => {
  const s = await abrir(t), jefa = await s.entrar('jefa', { duena: true }), j = await jefa.conectar(), x = await (await s.entrar('uno')).conectar(), y = await (await s.entrar('dos', { staff: true })).conectar(), C = capasDe(x.hola, 'uno')[0].id, dice = async m => { j.manda(m); return (await j.espera(q => q.t === 'aviso' || q.t === 'no')).x; };
  await y.pintar(linea(50, 100, 400, 100, { col: '#00ff00' })); await s.L.guardar(); await x.pintar(linea(50, 100, 400, 100)); await x.pintar(linea(50, 200, 400, 200)); await x.pintar(linea(50, 300, 400, 300, { c: C })); y.manda({ t: 'borrarde', u: 'uno' }); await y.pintar(linea(900, 900, 950, 900)); assert.equal(await color(jefa, 200, 200), '255,0,0,255', 'solo la dueña');
  for (const u of ['jefa', 'nadie', '__proto__']) assert.match(await dice({ t: 'borrarde', u }), /Elige/); assert.match(await dice({ t: 'borrarde', u: 'uno' }), /Borré los dibujos de uno/); const ve = async () => [await color(jefa, 200, 100), await color(jefa, 200, 200), await color(jefa, 200, 300, C)]; assert.deepEqual(await ve(), ['0,255,0,255', '0,0,0,0', '0,0,0,0']);
  assert.match(await dice({ t: 'ocultar', u: 'uno', si: false }), /No había nada/); x.manda({ t: 'rehacer' }); x.manda({ t: 'deshacer' }); await x.pintar(linea(600, 100, 700, 100)); assert.deepEqual(await ve(), ['0,255,0,255', '0,0,0,0', '0,0,0,0']); assert.equal(await color(jefa, 650, 100), '255,0,0,255', 'puede seguir pintando');
  const c = s.L.copias().find(q => q.tipo === 'antes'); assert.match(await dice({ t: 'recuperarcopia', id: c.id }), /Listo/); assert.deepEqual(await ve(), ['255,0,0,255', '255,0,0,255', '255,0,0,255'], 'la copia de antes lo trae de vuelta');
  await dice({ t: 'ocultar', u: 'uno', si: true }); assert.match(await dice({ t: 'borrarde', u: 'uno' }), /Borré/, 'aunque ya estuviera oculto'); assert.match(await dice({ t: 'ocultar', u: 'uno', si: false }), /No había nada/); assert.equal(await color(jefa, 200, 200), '0,0,0,0');
});

test('editar una forma: se quita solo esa, vuelve si se cancela o se va la conexión, y nadie toca la de otra persona', async t => {
  const s = await abrir(t), e = await s.entrar('ana'), ana = await e.conectar(), beto = await (await s.entrar('beto')).conectar(); let n = 0; const pide = (c, tipo, id) => { const r = `f${++n}`; c.manda({ t: tipo, id, r }); return c.espera(x => x.t === 'forma' && x.r === r).then(x => x.ok); }, ve = async (y, c) => { for (let i = 0; i < 40; i++) { if ((await color(e, 100, y) !== '0,0,0,0') === c) return true; await new Promise(z => setTimeout(z, 25)); } return false; };
  const a = await ana.pintar(linea(50, 50, 150, 50)), b = await ana.pintar(linea(50, 150, 150, 150)); assert.equal(await pide(beto, 'des', a.id), 0, 'la de otra persona no'); assert.ok(await ve(50, true)); assert.equal(await pide(ana, 'des', 'x'), 0); assert.equal(await pide(ana, 'des', 99999), 0);
  assert.equal(await pide(ana, 'des', a.id), 1); assert.ok(await ve(50, false)); assert.ok(await ve(150, true), 'la otra se queda'); assert.equal(await pide(ana, 'reh', a.id), 1); assert.ok(await ve(50, true), 'cancelar la devuelve');
  await pide(ana, 'des', a.id); ana.w.close(); assert.ok(await ve(50, true), 'si se corta, vuelve'); const otra = await e.conectar(), mas = await e.conectar(); assert.equal(await pide(otra, 'des', a.id), 1); assert.equal(await pide(mas, 'des', a.id), 1, 'al reconectar sigue con ella'); otra.w.close(); await new Promise(z => setTimeout(z, 200)); assert.ok(await ve(50, false), 'la conexión vieja ya no la devuelve');
  await mas.pintar(linea(50, 250, 150, 250)); mas.w.close(); await new Promise(z => setTimeout(z, 200)); assert.ok(await ve(50, false), 'confirmada: no vuelve'); assert.ok(await ve(250, true)); assert.ok(b.id);
});

test('stickers en el chat: solo los propios, con o sin audio, y se borran los que ya no usa nadie', async t => {
  const s = await abrir(t), dir = path.join(s.carpeta, 'stickers'), e = await s.entrar('ana'), ana = await e.conectar(), q = await s.entrar('beto'), beto = await q.conectar(), A = 'a'.repeat(32), B = 'b'.repeat(32); fs.mkdirSync(dir); for (const f of [`${A}.webp`, `${A}.mp3`, `${B}.webp`, `${'c'.repeat(32)}.webp`]) fs.writeFileSync(path.join(dir, f), f);
  const lista = async c => { c.manda({ t: 'stickers' }); return (await c.espera(x => x.t === 'stickers')).l; }; assert.deepEqual(await lista(ana), []);
  s.L.nuevoSticker({ u: 'ana', h: A, a: 1 }); assert.deepEqual((await ana.espera(x => x.t === 'stickers')).l, [{ h: A, a: 1 }], 'sale sin recargar'); s.L.nuevoSticker({ u: 'ana', h: B }); s.L.nuevoSticker({ u: 'ana', h: A, a: 1 }); s.L.nuevoSticker({ u: 'ana', h: '../gente' }); s.L.nuevoSticker({ u: 'nadie', h: A }); await new Promise(z => setTimeout(z, 50)); ana.llegan.length = 0; assert.deepEqual(await lista(ana), [{ h: A, a: 1 }, { h: B }], 'sin repetir, el último primero'); assert.deepEqual(await lista(beto), []);
  assert.equal((await q.pedir(`s/${A}.webp`)).status, 404, 'lo que no se ha mandado no lo ve nadie más'); beto.manda({ t: 'chat', st: A }); assert.match((await beto.espera(x => x.t === 'no' || x.t === 'aviso')).x, /ya no está/);
  ana.manda({ t: 'chat', x: '', st: A }); const m = (await beto.espera(x => x.t === 'chat')).m; assert.deepEqual([m.x, m.st], ['', { h: A, a: 1 }]); const r = await q.pedir(`s/${A}.mp3`); assert.deepEqual([r.status, r.headers.get('content-type')], [200, 'audio/mpeg']); assert.equal((await q.pedir(`s/${A}.webp`)).headers.get('content-type'), 'image/webp'); assert.equal((await q.pedir(`s/${B}.webp`)).status, 404); assert.equal((await fetch(`http://${s.base}/s/${A}.webp`)).status, 401);
  for (let i = 0; i < 24; i++) { const h = i.toString(16).padStart(32, '0'); fs.writeFileSync(path.join(dir, `${h}.webp`), 'x'); s.L.nuevoSticker({ u: 'ana', h }); } const viejo = new Date(Date.now() - 2 * HORA); for (const f of fs.readdirSync(dir)) if (/^[abc]/.test(f)) fs.utimesSync(path.join(dir, f), viejo, viejo); s.L.limpiarStickers(); const quedan = fs.readdirSync(dir); assert.ok(quedan.includes(`${A}.webp`) && quedan.includes(`${A}.mp3`), 'sigue en el chat'); assert.ok(!quedan.some(f => /^[bc]/.test(f))); assert.equal(quedan.length, 26);
});

test('stickers de WhatsApp: se guardan quietos, animados, con audio y los Lottie', async t => {
  const St = require('../lib/lienzo-stickers'), sharp = require('sharp'), AdmZip = require('adm-zip'), { execFileSync } = require('node:child_process'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st-')); carpetas.add(dir);
  const hoja = (n, c) => sharp(Buffer.concat(Array.from({ length: n }, (_, i) => Buffer.alloc(64 * 64 * 4, c + i * 60))), { raw: { width: 64, height: 64 * n, channels: 4, pageHeight: 64 } }).webp({ loop: 0, delay: Array(n).fill(100) }).toBuffer(), ogg = path.join(dir, 'x.ogg'); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', '-c:a', 'libopus', ogg]); let bajadas = 0;
  const mete = (b, n) => St.guardar(path.join(dir, 's'), { stickerMessage: { fileSha256: Buffer.alloc(32, n) } }, async () => { bajadas++; return b; }), lee = (r, x) => path.join(dir, 's', `${r.h}.${x}`), movido = await hoja(3, 20);
  const a = await mete(movido, 201); assert.equal((await sharp(lee(a, 'webp'), { animated: true }).metadata()).pages, 3, 'se sigue moviendo'); assert.equal(a.a, undefined); await mete(movido, 201); assert.equal(bajadas, 1, 'no se baja otra vez');
  const quieto = await hoja(1, 90); require('../lib/audiosticker').guardarOggPorContenido(Buffer.alloc(32, 202).toString('hex'), fs.readFileSync(ogg), 1); const b = await mete(quieto, 202); assert.equal(b.a, 1); assert.match(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', lee(b, 'mp3')]).toString(), /mp3/); await assert.rejects(mete(Buffer.from('<svg onload=1>mucho texto'), 203), /desconocido/);
  const z = new AdmZip(), capa = { ty: 4, ind: 1, ip: 0, op: 10, st: 0, ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 1, k: [{ t: 0, s: [100, 256], i: { x: [0.5], y: [0.5] }, o: { x: [0.5], y: [0.5] } }, { t: 10, s: [400, 256] }] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] } }, shapes: [{ ty: 'gr', it: [{ ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [90, 90] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0, 0, 1] }, o: { a: 0, k: 100 } }, { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } }] }] };
  z.addFile('animation/animation.json', Buffer.from(JSON.stringify({ v: '5.5.0', fr: 10, ip: 0, op: 10, w: 512, h: 512, layers: [capa] }))); const c = await mete(z.toBuffer(), 204); assert.ok((await sharp(lee(c, 'webp'), { animated: true }).metadata()).pages > 1, 'Lottie a WebP animado');
});
