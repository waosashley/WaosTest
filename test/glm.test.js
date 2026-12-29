require('./datos-aislados');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const falso = fs.mkdtempSync(path.join(os.tmpdir(), 'glm-'));
process.env.GLM_TMUX = `prueba-glm-${process.pid}`;
process.env.GLM_BIN = path.join(falso, 'glm');
process.env.CLAVE_DEL_BOT = 'secreta';
fs.writeFileSync(process.env.GLM_BIN, '#!/bin/sh\necho "LISTO $1 clave=[$CLAVE_DEL_BOT]"\nwhile read -r l; do [ "$l" = salir ] && exit 0; echo "ECO<$l> $(stty size)"; done\n', { mode: 0o755 });
const test = require('node:test');
const assert = require('node:assert/strict');
const leer = require('./leer-mensaje');
const { EventEmitter } = require('node:events');
const WebSocket = require('ws');
const Tunel = require('../lib/tunel');
const Dominio = require('../lib/dominio');
const U = require('../lib/utils');
const Glm = require('../lib/glm');
const plugin = require('../plugins/glm');
const Reaccion = require('../lib/reaccion');

const hay = p => !spawnSync(p, ['-V']).error;
const omitir = hay('tmux') && hay('python3') ? false : 'sin tmux o python3';
const limpiar = () => { spawnSync('tmux', ['-L', process.env.GLM_TMUX, 'kill-server']); };
test.after(() => { limpiar(); fs.rmSync(falso, { recursive: true, force: true }); });

let puerto;
function sinTunel(t) {
  t.mock.method(Dominio, 'activo', () => false);
  t.mock.method(Tunel, 'abrirTunel', async p => { puerto = p; return { url: `http://127.0.0.1:${p}/`, cerrar() {}, proceso: new EventEmitter() }; });
}
async function entrar(url) {
  const clave = url.split('#clave=')[1];
  const r = await fetch(`http://127.0.0.1:${puerto}/api/entrar`, { method: 'POST', headers: { 'x-panel': '1' }, body: JSON.stringify({ clave }) });
  return { codigo: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
function abrir(cookie, origen = `http://127.0.0.1:${puerto}`, tamano = { c: 90, f: 20 }) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/vivo`, { headers: { ...(cookie && { cookie }), ...(origen && { origin: origen }) } });
  const s = { ws, texto: '', error: null, codigo: null };
  ws.on('open', () => ws.send(JSON.stringify(tamano)));
  ws.on('message', d => { s.texto += d; });
  ws.on('error', e => { s.error = e.message; });
  s.cerrado = new Promise(r => ws.on('close', c => { s.codigo = c; r(c); }));
  s.ver = async patron => {
    for (let i = 0; i < 100; i++) { if (patron.test(s.texto)) return; await new Promise(r => setTimeout(r, 50)); }
    assert.fail(`no apareció ${patron}: ${JSON.stringify(s.texto.slice(-500))}`);
  };
  return s;
}

test('glm: la terminal web exige sesión, escribe, cambia de tamaño y no pierde la conversación', { skip: omitir }, async t => {
  sinTunel(t);
  t.after(() => Glm.detener());
  const url = await Glm.enlace();
  const { cookie } = await entrar(url);
  assert.equal((await entrar(url)).codigo, 401, 'el enlace sirve una vez');

  for (const [c, o, esperado] of [[null, undefined, /401/], ['__Host-glm=falsa', undefined, /401/], [cookie, 'https://otra.example', /403/], [cookie, null, /403/]]) {
    const mala = abrir(c, o);
    await mala.cerrado;
    assert.match(mala.error, esperado);
  }

  const a = abrir(cookie);
  await a.ver(/LISTO --continue clave=\[\]/); // sigue la última y no hereda las claves del bot
  a.ws.send(Buffer.from('¡hola ñ!\r'));
  await a.ver(/ECO<¡hola ñ!> 20 90/);
  a.ws.send(JSON.stringify({ c: 70, f: 15 }));
  await new Promise(r => setTimeout(r, 300));
  a.ws.send(Buffer.from('chica\r'));
  await a.ver(/ECO<chica> 15 70/);
  a.ws.close();
  await a.cerrado;

  const b = abrir(cookie);
  await b.ver(/ECO<¡hola ñ!>/);
  b.ws.send(JSON.stringify({ s: -5 }));
  b.ws.send(Buffer.from('tras subir\r'));
  await b.ver(/ECO<tras subir>/);

  // Un enlace nuevo cierra la página anterior, no la conversación
  const nueva = await entrar(await Glm.enlace());
  assert.equal(await b.cerrado, 4001);
  const c = abrir(nueva.cookie);
  await c.ver(/ECO<tras subir>/);
  c.ws.send(Buffer.from('salir\r'));
  assert.equal(await c.cerrado, 4002, 'glm terminó');
  const d = abrir(nueva.cookie);
  await d.ver(/LISTO/);

  assert.equal(await Glm.detener(), true);
  assert.equal(await d.cerrado, 4001);
  assert.notEqual(spawnSync('tmux', ['-L', process.env.GLM_TMUX, 'has-session']).status, 0);
  assert.equal(await Glm.detener(), false);
});

test('glm: la página incluye la terminal y solo permite su propio script', { skip: omitir }, async t => {
  sinTunel(t);
  t.after(() => Glm.detener());
  await Glm.enlace();
  const r = await fetch(`http://127.0.0.1:${puerto}/`);
  const html = await r.text();
  assert.equal(html.match(/<script/g).length, 1);
  assert.ok(!html.includes('/*XTERM_'));
  assert.match(r.headers.get('content-security-policy'), new RegExp(`connect-src 'self' wss://127\\.0\\.0\\.1:${puerto};`));
  assert.equal((await fetch(`http://127.0.0.1:${puerto}/api/estado`)).status, 401);
});

test('!glm: todo por susurro y sin reacciones, también los errores; nunca en público', async t => {
  let duena = true, falla = false, abre = true;
  const susurros = [], publicos = [];
  t.mock.method(U, 'esPrincipalVerdadera', () => duena);
  t.mock.method(U, 'esPrincipalReal', () => duena);
  t.mock.method(console, 'error', () => {});
  t.mock.method(U, 'relayPrivadoEnGrupo', async (_s, g, j, m) => { if (falla) throw new Error('x'); susurros.push([g, j, leer(m)]); });
  const enlace = t.mock.method(Glm, 'enlace', async () => { if (!abre) throw new Error('/ruta/interna'); return 'https://x/#clave=1'; });
  t.mock.method(Glm, 'rapido', () => true);
  t.mock.method(Glm, 'detener', async () => true);
  const echar = t.mock.method(Glm, 'echar', () => true);
  const usar = async (args = [], extra = {}) => {
    susurros.length = publicos.length = 0;
    await plugin.run({ sock: { sendMessage: async (...a) => publicos.push(a), relayMessage: async (j, m) => publicos.push(leer(m)) }, groupJid: 'g@g.us', senderJid: 'yo@lid', args, reply: async m => { publicos.push(m.text); }, ...extra });
    return susurros.map(s => s[2]).join('\n');
  };
  assert.match(await usar(), /https:\/\/x\/#clave=1/);
  assert.deepEqual(susurros[0].slice(0, 2), ['g@g.us', 'yo@lid']);
  assert.equal(publicos.length, 0);
  assert.match(await usar(['stop']), /GLM cerrado/);
  assert.match(await usar(['otra']), /Uso/);
  abre = false;
  assert.match(await usar(), /❌/);
  assert.ok(!susurros[0][2].includes('/ruta'));
  assert.equal(publicos.length, 0);
  abre = true; falla = true;
  await usar();
  assert.equal(publicos.length, 0, 'si el susurro falla, no lo dice en público');
  assert.equal(echar.mock.callCount(), 1, 'y anula el enlace');
  falla = false; duena = false;
  const antes = enlace.mock.callCount();
  assert.match(await usar(), /Solo la dueña/);
  assert.equal(enlace.mock.callCount(), antes);
  assert.equal(publicos.length, 0);
  duena = true;
  await usar([], { groupJid: 'yo@s.whatsapp.net' });
  assert.match(publicos[0], /https:\/\/x/, 'en privado responde normal');

  const reacciones = [];
  const seg = Reaccion.seguimiento({ sendMessage: async (...a) => reacciones.push(a) }, 'g', {}, plugin.silencioso);
  seg.marcarFallo('❌');
  await seg.terminar(true);
  assert.equal(reacciones.length, 0);
});
