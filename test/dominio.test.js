require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
require('../lib/tunel').abrirTunel = async () => { throw new Error('no debía usar el túnel'); };
const U = require('../lib/utils');
const Dominio = require('../lib/dominio');
const Panel = require('../lib/panel');
const comando = require('../plugins/dominio');

U.activarDuenaPrincipal('100@s.whatsapp.net');
Panel.preparar(new Map([['menu', { name: 'menu', categorias: [] }]]), () => null);
const TOKEN = 'a1b2c3d4-0000-1111-2222-333344445555';
const llave = path.join(U.DATA_DIR, 'k.pem'), cert = path.join(U.DATA_DIR, 'c.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', llave, '-out', cert, '-days', '60', '-subj', '/CN=*.mibot.duckdns.org'], { stdio: 'ignore' });

let pedidos = 0, duck = [];
Dominio.red.puerto = 0;
Dominio.red.duck = async p => { duck.push(p); };
Dominio.red.certificado = async () => { pedidos++; return { llave: fs.readFileSync(llave, 'utf8'), certificado: fs.readFileSync(cert, 'utf8') }; };
let puerto;
const escuchar = https.Server.prototype.listen;
https.Server.prototype.listen = function (...a) { this.once('listening', () => { puerto = this.address().port; }); return escuchar.apply(this, a); };

const pedir = (host, ruta = '/', { cuerpo, cabeceras = {} } = {}) => new Promise((ok, mal) => {
  const r = https.request({ host: '127.0.0.1', port: puerto, path: ruta, method: cuerpo ? 'POST' : 'GET', rejectUnauthorized: false, headers: { Host: host, 'X-Panel': '1', ...cabeceras } }, async res => {
    let t = ''; for await (const x of res) t += x;
    ok({ status: res.statusCode, t, h: res.headers });
  });
  r.on('error', mal); r.end(cuerpo && JSON.stringify(cuerpo));
});
async function escribir(args, chat = '100@s.whatsapp.net', quien = '100@s.whatsapp.net') {
  const r = [];
  await comando.run({ sock: { sendMessage: async (_j, c) => r.push(c.text) }, groupJid: chat, senderJid: quien, args, reply: async c => r.push(c.text) });
  return r;
}
test.after(() => { Panel.cerrar(); Dominio.detener(); });

test('solo la dueña principal, por privado y con datos bien escritos', async () => {
  assert.match((await escribir(['mibot', TOKEN], undefined, '200@s.whatsapp.net'))[0], /Solo la dueña/);
  assert.match((await escribir(['mibot', TOKEN], '1@g.us'))[0], /Borra ese mensaje/);
  for (const a of [['mibot'], ['mi_bot', TOKEN], ['a.b', TOKEN], ['mibot', 'x']]) assert.match((await escribir(a))[0], /duckdns\.org/);
  assert.equal(pedidos + duck.length, 0);
});

test('no se usa hasta que alguien de fuera abre la prueba', async () => {
  const r = await escribir(['https://MiBot.duckdns.org/', TOKEN]);
  assert.match(r.at(-1), /https:\/\/prueba\.mibot\.duckdns\.org/);
  assert.ok(!r.join('').includes(TOKEN));
  assert.equal(Dominio.activo(), false);
  assert.equal((await pedir('prueba.mibot.duckdns.org')).status, 200);
  assert.equal(Dominio.activo(), false, 'una visita desde la propia VPS no demuestra nada');
  Dominio.red.cualquierIp = true;
  await pedir('prueba.mibot.duckdns.org');
  assert.equal(Dominio.activo(), true);
  assert.match((await escribir([]))[0], /está funcionando/);
});

test('cada página va en su subdominio, sin túnel, y lo demás no responde', async () => {
  const enlace = await Panel.enlace();
  assert.match(enlace, /^https:\/\/panel\.mibot\.duckdns\.org\/#clave=/);
  const p = await pedir('panel.mibot.duckdns.org');
  assert.equal(p.status, 200);
  assert.ok(p.h['content-security-policy'] && p.h['strict-transport-security']);
  assert.equal((await pedir('panel.mibot.duckdns.org', '/api/datos')).status, 401);
  assert.equal((await pedir('admin.mibot.duckdns.org')).status, 404, 'esa página no está abierta');
  const e = await pedir('panel.mibot.duckdns.org', '/api/entrar', { cuerpo: { clave: enlace.split('=')[1] } });
  assert.match(e.h['set-cookie'][0], /^__Host-panel=/);
  assert.equal((await pedir('admin.mibot.duckdns.org', '/api/datos', { cabeceras: { Cookie: e.h['set-cookie'][0].split(';')[0] } })).status, 404);
  for (const h of ['1.2.3.4', 'mibot.duckdns.org', 'panel.otro.duckdns.org']) await assert.rejects(pedir(h), h);
  Panel.cerrar();
  assert.equal((await pedir('panel.mibot.duckdns.org')).status, 404);
});

test('si falla otro intento sigue el dominio anterior; off lo quita y al arrancar se recupera', async () => {
  const bien = Dominio.red.duck;
  Dominio.red.duck = async () => { throw new Error('DuckDNS no aceptó el subdominio o el token'); };
  assert.match((await escribir(['otro', TOKEN])).at(-1), /no aceptó/);
  assert.equal(Dominio.estado().nombre, 'mibot.duckdns.org');
  assert.equal(Dominio.activo(), true);
  Dominio.detener();
  assert.equal(Dominio.activo(), false);
  await Dominio.iniciar(); // DuckDNS caído: con el certificado guardado se sirve igual
  assert.equal(Dominio.activo(), true);
  Dominio.red.duck = bien;
  assert.equal(pedidos, 1, 'no se pide otro certificado si el que hay sirve');
  assert.match((await escribir(['off']))[0], /Listo/);
  assert.equal(Dominio.activo(), false);
  await assert.rejects(Panel.enlace(), /túnel/);
});
