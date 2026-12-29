require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../lib/utils');
const Acceso = require('../lib/acceso');

U.activarDuenaPrincipal('100@s.whatsapp.net');
U.darRol('vip', ['200@s.whatsapp.net']);
const PERSONAS = { duena: ['100', true, true], vip: ['200', true, true], admin: ['300', false, true], nadie: ['400', false, false] };
const pasan = (plugin, extra = {}) => Object.entries(PERSONAS).filter(([, [num, isOwner, isAdmin]]) =>
  Acceso.mirar(plugin, { ids: [`${num}@s.whatsapp.net`, null], isOwner, isAdmin, ...extra }).permite).map(([k]) => k);
const abierto = (plugin, quien, extra = {}) => {
  const [num, isOwner, isAdmin] = PERSONAS[quien];
  return Acceso.mirar(plugin, { ids: [`${num}@s.whatsapp.net`], isOwner, isAdmin, ...extra }).abierto;
};

const todos = new Map(), archivos = new Map();
for (const f of fs.readdirSync(path.join(__dirname, '../plugins')).filter(x => x.endsWith('.js'))) {
  const m = require(`../plugins/${f}`);
  for (const p of [m].flat()) if (p?.name) { todos.set(p.name, p); archivos.set(p.name, f); for (const a of p.aliases || []) todos.set(a, p); }
}

test('cada nivel deja pasar a quien debe', () => {
  const p = { name: 'prueba', public: true };
  const todosPasan = ['duena', 'vip', 'admin', 'nadie'];
  assert.deepEqual(pasan(p), todosPasan);
  Acceso.poner(p, 'staff');
  assert.deepEqual(pasan(p), ['duena', 'vip', 'admin']);
  Acceso.poner(p, 'duena');
  assert.deepEqual(pasan(p), ['duena']);
  assert.deepEqual(pasan(p, { subbot: true }), ['duena']);
  U.simularRol('vip', '100@s.whatsapp.net');
  assert.deepEqual(pasan(p), [], '!profile también cuenta');
  U.quitarSimulacion('100@s.whatsapp.net');
  Acceso.poner(p, 'publico');
  assert.deepEqual([pasan(p), U.loadJSON('accesoComandos.json', {})], [todosPasan, {}]);

  const deStaff = { name: 'destaff' };
  assert.deepEqual(pasan(deStaff), ['duena', 'vip', 'admin']);
  Acceso.poner(deStaff, 'publico');
  assert.deepEqual([pasan(deStaff), abierto(deStaff, 'nadie')], [todosPasan, true]);
  Acceso.poner(deStaff, 'staff');
});

test('por privado, abrir un comando no lo pone al alcance de cualquiera', () => {
  const p = { name: 'porprivado', privado: true };
  Acceso.poner(p, 'publico');
  assert.deepEqual(pasan(p, { privadoPrincipal: true }), ['duena', 'vip']);
  Acceso.poner(p, 'duena');
  assert.deepEqual(pasan(p, { privadoPrincipal: true }), ['duena']);
  Acceso.poner(p, 'staff');
});

test('los comandos que controlan el servidor o los roles no se pueden cambiar', () => {
  for (const n of ['sh', 'eval', 'update', 'panel', 'vnc', 'glm', 'dominio', 'code', 'owner', 'vip', 'tester', 'subbot']) {
    assert.throws(() => Acceso.poner(todos.get(n), 'publico'), /no se puede/, n);
  }
  U.saveJSON('accesoComandos.json', { sh: 'publico' });
  delete require.cache[require.resolve('../lib/acceso')];
  const nuevo = require('../lib/acceso');
  assert.equal(nuevo.nivel(todos.get('sh')), 'duena', 'ni tocando el archivo');
  assert.equal(nuevo.mirar(todos.get('sh'), { ids: ['400@s.whatsapp.net'], isOwner: false, isAdmin: false }).permite, false);
  U.saveJSON('accesoComandos.json', {});
});

test('un comando con filtro propio se abre de verdad desde el panel', async () => {
  const ping = todos.get('ping');
  const usar = async quien => {
    const textos = [], [num, isOwner, isAdmin] = PERSONAS[quien], ids = { senderJid: `${num}@s.whatsapp.net`, senderPn: null };
    const { permite, abierto } = Acceso.mirar(ping, { ids: [ids.senderJid], isOwner, isAdmin });
    if (permite) await ping.run({ ...ids, abierto, sock: {}, args: [], reply: async m => { textos.push(m.text); return { key: {} }; } });
    return textos.join(' ');
  };
  assert.match(await usar('nadie'), /🔒/);
  Acceso.poner(ping, 'publico');
  assert.match(await usar('nadie'), /Pong/);
  Acceso.poner(ping, 'duena');
  assert.equal(await usar('vip'), '');
  Acceso.poner(ping, 'staff');
});

test('aunque !playcall sea solo de la dueña, cualquiera puede pedir que no lo llamen', () => {
  const playcall = todos.get('playcall');
  Acceso.poner(playcall, 'duena');
  assert.deepEqual([pasan(playcall, { args: ['@1', 'canción'] }), pasan(playcall, { args: ['off'] }).length], [['duena'], 4]);
  assert.equal(Acceso.valeEnPagina('playcallweb', ['200@s.whatsapp.net']), true);
  assert.equal(Acceso.valeEnPagina('playcallweb', ['400@s.whatsapp.net']), false);
  Acceso.poner(playcall, 'staff');
});

test('todo comando con un filtro propio está apuntado y respeta el panel', () => {
  const apuntados = new Set(Object.values(Acceso.POR_DENTRO).flat());
  for (const n of apuntados) assert.equal(todos.get(n)?.name, n, `${n} existe`);
  // Rechazo al principio de run() a quien no sea owner: sin apuntarlo, el panel diría «público» y el comando se negaría
  const filtro = /run: async \([^\n]*\n(?:    const[^\n]*\n)?    if \((!abierto && )?!(?:U\.(?:isBotOwner|esPrincipalReal|esDuenaPrincipal)\(|isOwner)/;
  for (const [n, f] of archivos) {
    const m = filtro.exec(fs.readFileSync(path.join(__dirname, '../plugins', f), 'utf8'));
    if (m && archivos.get(n) === f) assert.ok(apuntados.has(n), `${n} (${f}) tiene filtro propio y falta en lib/acceso.js`);
  }
});

test('las secciones traen todos los comandos una vez y con descripción', () => {
  const secciones = Acceso.secciones(todos, ['miau']);
  const fichas = secciones.flatMap(([, l]) => l);
  const nombres = fichas.map(c => c.n);
  assert.deepEqual([...nombres].sort(), [...new Set([...todos.values()].map(p => p.name)), 'miau'].sort());
  assert.deepEqual(fichas.filter(c => !c.d).map(c => c.n), []);
  assert.deepEqual(Acceso.niveles(secciones).miau, 'publico');
});
