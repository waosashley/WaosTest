const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http'), https = require('node:https'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const reenviar = require('../lib/gd-reenvio');

const HOST = 'gd.prueba.duckdns.org';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', `/CN=${HOST}`, '-addext', `subjectAltName=DNS:${HOST}`, '-keyout', `${dir}/k`, '-out', `${dir}/c`], { stdio: 'ignore' });
const cert = fs.readFileSync(`${dir}/c`);
const oir = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const pedir = (port, opciones = {}, cuerpo) => new Promise((ok, mal) => {
  const r = http.request({ host: '127.0.0.1', port, agent: false, ...opciones }, async res => { const p = []; for await (const x of res) p.push(x); ok({ codigo: res.statusCode, cabeceras: res.headers, cuerpo: Buffer.concat(p) }); });
  r.on('error', mal); r.end(cuerpo);
});

test('gd: pasa petición y respuesta enteras, 502 si el servicio no está', async t => {
  let visto;
  const servicio = https.createServer({ key: fs.readFileSync(`${dir}/k`), cert }, async (req, res) => {
    visto = { method: req.method, url: req.url, headers: req.headers };
    if (req.url === '/no') { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{}'); }
    const p = []; for await (const x of req) p.push(x);
    const b = Buffer.concat(p); res.writeHead(201, { 'Content-Length': b.length, 'X-Interna': '1' }); res.end(b);
  });
  const puerta = http.createServer((req, res) => reenviar(req, res, HOST));
  Object.assign(reenviar.destino, { port: await oir(servicio), ca: cert });
  const puerto = await oir(puerta);
  t.after(() => { for (const s of [servicio, puerta]) { s.close(); s.closeAllConnections(); } fs.rmSync(dir, { recursive: true, force: true }); });

  const nivel = crypto.randomBytes(10 * 1024 * 1024);
  const r = await pedir(puerto, { method: 'PUT', path: '/niveles/a.gmd?x=1', headers: { Authorization: 'Bearer abc', 'Content-Length': nivel.length, 'Content-Type': 'application/octet-stream', Cookie: 'privada=1' } }, nivel);
  assert.equal(r.codigo, 201);
  assert.ok(r.cuerpo.equals(nivel));
  assert.equal(r.cabeceras['x-interna'], undefined);
  assert.equal(visto.method, 'PUT');
  assert.equal(visto.url, '/niveles/a.gmd?x=1');
  assert.equal(visto.headers.host, HOST);
  assert.equal(visto.headers.authorization, 'Bearer abc');
  assert.equal(visto.headers['content-length'], String(nivel.length));
  assert.equal(visto.headers['content-type'], 'application/octet-stream');
  assert.equal(visto.headers.cookie, undefined);

  assert.equal((await pedir(puerto, { path: '/no' })).codigo, 401);

  servicio.close(); servicio.closeAllConnections();
  assert.equal((await pedir(puerto, { path: '/salud' })).codigo, 502);
});
