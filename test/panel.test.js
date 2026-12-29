require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

// Sin túnel real: la página se pide directamente al servidor local
const tuneles = { cerrados: 0 };
const Tunel = require('../lib/tunel');
Tunel.abrirTunel = async (puerto, ruta) => ({ url: `http://127.0.0.1:${puerto}${ruta}`, proceso: new EventEmitter(), cerrar: () => { tuneles.cerrados++; } });

const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');
const ImageBans = require('../lib/imagebans');
const Historial = require('../lib/historial');
const Antilink = require('../lib/antilink');
const Greetings = require('../lib/greetings');
const Scheduler = require('../lib/scheduler');
const WarnLimit = require('../lib/warnlimit');
const Mutes = require('../lib/mutes');
const Analiticas = require('../lib/panel-analiticas');
const Panel = require('../lib/panel');
const comando = require('../plugins/panel');

const G1 = '1@g.us', G2 = '2@g.us', COM = '9@g.us';
const h = n => String(n).repeat(64).slice(0, 64);
const plugins = new Map();
for (const n of ['menu', 'kick', 'ban', 'pclub', 'blockcmd', 'panel']) plugins.set(n, { name: n });
plugins.set('menu', require('../plugins/menu'));
plugins.set('expulsar', plugins.get('kick'));

const enviados = [];
const sock = {
  user: { id: '999:1@s.whatsapp.net', lid: '888:1@lid' }, ws: { isOpen: true },
  groupFetchAllParticipating: async () => ({
    [G1]: { id: G1, subject: 'Uno <b>', linkedParent: COM, participants: [{ id: '888@lid', admin: 'admin' }, { id: '5@lid' }] },
    [G2]: { id: G2, subject: 'Dos', participants: [{ id: '888@lid' }] },
    [COM]: { id: COM, subject: 'Comu', isCommunity: true, participants: [] },
  }),
  onWhatsApp: async n => (n === '10000000000' ? [] : [{ exists: true, jid: `${n}@s.whatsapp.net` }]),
  signalRepository: { lidMapping: { getLIDForPN: async j => `77${U.userNum(j)}:0@lid`, getPNForLID: async l => (l.startsWith('77') ? `${U.userNum(l).slice(2)}:0@s.whatsapp.net` : null) } },
  sendMessage: async (jid, c) => { enviados.push([jid, c]); },
};
Panel.preparar(plugins, () => sock);

const pedir = (base, ruta, { datos, cookie, cab } = {}) => fetch(base + ruta, {
  method: datos ? 'POST' : 'GET', body: datos && JSON.stringify(datos),
  headers: { ...(datos && { 'X-Panel': '1' }), ...(cookie && { Cookie: cookie }), ...cab },
});
async function sesion() {
  const [base, clave] = (await Panel.enlace()).split('/#clave=');
  const r = await pedir(base, '/api/entrar', { datos: { clave } });
  return { base, clave, cookie: r.headers.get('set-cookie').split(';')[0], set: r.headers.get('set-cookie') };
}
const leer = async s => (await (await pedir(s.base, '/api/datos', s)).json()).S;
// Cambia una copia de los datos y la guarda como lo hace la página
async function cambiar(s, fn) {
  const antes = await leer(s);
  const despues = structuredClone(antes);
  fn(despues, despues.groups.find(g => g.id === G1));
  return pedir(s.base, '/api/guardar', { ...s, datos: { antes, despues } });
}
test.afterEach(() => Panel.cerrar());

test('el enlace sirve una sola vez y sin sesión no se ve nada', async () => {
  const s = await sesion();
  assert.match(s.set, /^__Host-panel=[0-9a-f]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
  assert.equal((await pedir(s.base, '/api/entrar', { datos: { clave: s.clave } })).status, 401);
  for (const ruta of ['/api/datos', '/api/estado', '/api/analiticas', `/media/s/${h(1)}`]) assert.equal((await pedir(s.base, ruta)).status, 401);
  assert.equal((await pedir(s.base, '/api/guardar', { datos: {} })).status, 401);
  assert.equal((await pedir(s.base, '/api/guardar', { ...s, datos: {}, cab: { 'X-Panel': '' } })).status, 403);
  assert.equal((await pedir(s.base, '/api/datos', s)).status, 200);
  const pagina = await pedir(s.base, '/');
  assert.match(pagina.headers.get('content-security-policy'), /script-src 'nonce-/);
  assert.match(await pagina.text(), /<html lang="es" data-vivo>[^]*<script nonce="/);
});

test('la sesión caduca sin uso y las consultas automáticas no la alargan', async t => {
  const s = await sesion();
  const real = Date.now;
  t.after(() => { Date.now = real; });
  Date.now = () => real() + 29 * 60 * 1000;
  assert.equal((await pedir(s.base, '/api/estado', { ...s, cab: { 'X-Auto': '1' } })).status, 200);
  Date.now = () => real() + 31 * 60 * 1000;
  assert.equal((await pedir(s.base, '/api/estado', s)).status, 401);
});

test('cerrar el panel corta la sesión y el túnel', async () => {
  const s = await sesion();
  const antes = tuneles.cerrados;
  assert.equal(Panel.cerrar(), true);
  assert.equal(tuneles.cerrados, antes + 1);
  await assert.rejects(pedir(s.base, '/api/datos', s));
  assert.equal(Panel.cerrar(), false);
});

test('las claves del servidor nunca llegan a la página', async t => {
  const previo = process.env.DEEPSEEK_API_KEY;
  t.after(() => { if (previo === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = previo; });
  process.env.DEEPSEEK_API_KEY = 'clave-super-secreta';
  const s = await sesion();
  for (const ruta of ['/', '/api/datos', '/api/estado', '/api/analiticas']) assert.doesNotMatch(await (await pedir(s.base, ruta, s)).text(), /clave-super-secreta/);
});

test('guarda los ajustes de un grupo con las funciones del bot', async () => {
  const s = await sesion();
  const r = await cambiar(s, (d, g) => {
    for (const k of Object.keys(g.on)) if (k !== 'audio') g.on[k] = true;
    g.warns = { limit: 4, mod: '+57 300 555 0100', stickers: false };
    g.hi = { on: true, text: 'Hola {user}' };
    g.auto.push(['reglas', 'Lee la descripción']);
    g.words.push('spam');
    g.block.push('kick');
    g.links.push('573005550111');
    g.muted.push('573005550122');
    g.times.push(['cierre', '23:00', 'count-tag', 'A dormir']);
    d.general.name = 'Mi bot';
  });
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(Antilink.estado(G1).enabled, true);
  assert.deepEqual(Antilink.estado(G1).allowed, ['573005550111', '77573005550111']);
  assert.deepEqual(WarnLimit.obtener(G1), { limite: 4, mod: '573005550100@s.whatsapp.net' });
  assert.equal(U.stickerWarnsOff[G1], true);
  assert.deepEqual(Greetings.obtener(G1, 'bienvenida'), { on: true, texto: 'Hola {user}' });
  assert.deepEqual(U.groupBannedWords[G1], ['spam']);
  assert.deepEqual(U.blockedCmds[G1], ['kick']);
  assert.ok(Mutes.estaMuteado(G1, '573005550122@s.whatsapp.net') && Mutes.estaMuteado(G1, '77573005550122@lid'));
  assert.equal(Scheduler.listFor(G1)[0].countdown && Scheduler.listFor(G1)[0].tag, true);
  assert.equal(U.getBotName(), 'Mi bot');

  const { S } = await r.json();
  const g = S.groups.find(x => x.id === G1);
  assert.ok(Object.entries(g.on).every(([k, on]) => on === (k !== 'audio')));
  assert.equal(g.admin, true);
  assert.equal(S.groups.find(x => x.id === G2).admin, false);
  assert.equal(g.links.length, 1, 'número y LID son la misma persona');
  assert.equal(S.groups.length, 2, 'la comunidad no es un grupo');

  assert.equal((await cambiar(s, (d, x) => { x.links = []; x.muted = []; x.times = []; x.words = []; x.block = []; x.auto = []; x.warns = { limit: 0, mod: '', stickers: true }; })).status, 200);
  assert.deepEqual(Antilink.estado(G1).allowed, []);
  assert.deepEqual([Mutes.listar(G1), Scheduler.listFor(G1), U.groupBannedWords[G1], U.blockedCmds[G1], WarnLimit.obtener(G1)], [[], [], undefined, undefined, {}]);
});

test('lo que cambió mientras tanto en WhatsApp se respeta', async () => {
  const s = await sesion();
  U.groupBannedWords[G1] = ['uno', 'dos'];
  const r = await cambiar(s, (d, g) => {
    g.words = g.words.filter(w => w !== 'uno');
    U.groupBannedWords[G1].push('tres');
  });
  assert.equal(r.status, 200);
  assert.deepEqual(U.groupBannedWords[G1], ['dos', 'tres']);
  delete U.groupBannedWords[G1];
});

test('si algo no es válido no se guarda nada', async () => {
  const s = await sesion();
  const casos = [
    [d => { d.general.prefix = 'ab'; }, /prefijo/], [(d, g) => { g.muted.push('10000000000'); }, /no está en WhatsApp/],
    [(d, g) => { g.block.push('blockcmd'); }, /no se puede bloquear/], [(d, g) => { g.block.push('expulsar'); }, /no se puede bloquear/],
    [(d, g) => { g.times.push(['cierre', '25:00', '', '']); }, /horario/], [d => { d.roles.push(['573005550133', 'tester', '']); }, /rol/],
    [d => { d.roles.push(['573005550133', 'principal', '']); }, /rol/], [(d, g) => { g.hi.text = ' '; }, /vacío/],
  ];
  for (const [fn, error] of casos) {
    const r = await cambiar(s, (d, g) => { g.words.push('no-debe-quedar'); fn(d, g); });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, error);
    assert.equal(U.groupBannedWords[G1], undefined);
  }
  assert.equal(U.getPrefix(), '!');
});

test('los permisos se cambian por comando y los fijos no se tocan', async () => {
  const Acceso = require('../lib/acceso');
  const s = await sesion();
  const { S, perms } = await (await pedir(s.base, '/api/datos', s)).json();
  const fichas = perms.flatMap(([, l]) => l);
  assert.equal(new Set(fichas.map(c => c.n)).size, fichas.length, 'cada comando sale una vez');
  assert.deepEqual([S.acceso.menu, S.acceso.kick, S.acceso.panel], ['publico', 'staff', 'duena']);

  const r = await cambiar(s, d => { d.acceso.kick = 'publico'; d.acceso.menu = 'duena'; });
  assert.equal(r.status, 200, await r.clone().text());
  assert.deepEqual([(await r.json()).S.acceso.kick, U.loadJSON('accesoComandos.json', {})], ['publico', { kick: 'publico', menu: 'duena' }]);
  for (const cambio of [{ panel: 'publico' }, { kick: 'todos' }, { expulsar: 'publico' }, { nohay: 'publico' }]) {
    const mal = await cambiar(s, d => { d.acceso.menu = 'staff'; Object.assign(d.acceso, cambio); });
    assert.equal(mal.status, 400);
    assert.equal(Acceso.nivel(plugins.get('menu')), 'duena', 'no se guarda nada');
  }
  assert.equal((await cambiar(s, d => { d.acceso.kick = 'staff'; d.acceso.menu = 'publico'; })).status, 200);
  assert.deepEqual(U.loadJSON('accesoComandos.json', {}), {}, 'lo normal no se guarda');
});

test('los avisos de !miembrosfb se eligen por grupo y las cookies no llegan a la página', async t => {
  const FB = require('../plugins/miembrosfb');
  const miradas = t.mock.method(FB, 'vigilar', async () => {});
  await FB.run({ sock, msg: {}, groupJid: G1, isOwner: true, args: ['cookies', 'c_user=1;', 'xs=cookie-secreta'], reply: async () => {} });
  const s = await sesion();
  assert.doesNotMatch(await (await pedir(s.base, '/api/datos', s)).text(), /cookie-secreta/);
  const r = await cambiar(s, d => { d.fb = { grupo: 'https://www.facebook.com/groups/123456/', avisos: [G2] }; });
  assert.equal(r.status, 200, await r.clone().text());
  const { S } = await r.json();
  assert.deepEqual([S.fb, S.fbInfo.cookies], [{ grupo: '123456', avisos: [G2] }, 'ok']);
  await new Promise(setImmediate);
  assert.equal(miradas.mock.callCount(), 1);
  assert.equal((await cambiar(s, d => { d.fb.avisos.push('ajeno@g.us'); })).status, 400);
  assert.equal((await cambiar(s, d => { d.fb.grupo = '??'; })).status, 400);
  await cambiar(s, d => { d.fb.avisos = []; });
  assert.deepEqual((await leer(s)).fb.avisos, []);
});

test('da y quita roles, pero nunca a la dueña principal', async t => {
  const s = await sesion();
  assert.equal((await cambiar(s, d => { d.roles.push(['573005550144', 'vip', '24 horas'], ['573005550155', 'subbot', '']); })).status, 200);
  const S = await leer(s);
  assert.deepEqual(S.roles.map(r => r[1]), ['vip', 'subbot']);
  assert.equal((await cambiar(s, d => { d.roles = []; })).status, 200);
  assert.deepEqual((await leer(s)).roles, []);
  const original = U.listarPrincipal;
  U.listarPrincipal = () => ['573005550199'];
  t.after(() => { U.listarPrincipal = original; });
  assert.equal((await cambiar(s, d => { d.roles.push(['573005550199', 'vip', '']); })).status, 400);
  assert.equal((await cambiar(s, d => { d.roles = []; })).status, 400);
});

test('los baneados se ven, se escuchan y cambian de sitio', async () => {
  const sticker = h(1), sonido = h(2), audio = h(3), imagen = h(4), ajeno = h(5);
  fs.writeFileSync(path.join(U.STICKERS_DIR, `${sticker}.webp`), 'webp');
  fs.writeFileSync(path.join(U.STICKERS_DIR, `${sticker}.ogg`), 'ogg');
  fs.writeFileSync(path.join(U.STICKERS_DIR, `${ajeno}.webp`), 'no baneado');
  fs.writeFileSync(path.join(U.IMAGES_DIR, `${imagen}.jpg`), 'jpg');
  U.saveJSON('stickerAudio.json', { [sticker]: { seconds: 3, audioSha: sonido } });
  StickerBans.banearGlobal([sticker, sonido, `fp:${sticker}`], { nowarn: true });
  StickerBans.banearGrupo(G2, [audio, `fp:${audio}`], true);
  ImageBans.banearGrupo(G1, [imagen], true);

  const s = await sesion();
  const de = S => Object.fromEntries(S.bans.map(b => [b.id, b]));
  let b = de(await leer(s));
  assert.deepEqual(Object.keys(b).sort(), [sticker, audio, imagen].sort());
  assert.deepEqual([b[sticker].t, b[sticker].all, b[sticker].warn, b[sticker].s], ['sticker', true, false, 3]);
  assert.deepEqual([b[audio].t, b[audio].g, b[imagen].t], ['audio', [G2], 'imagen']);
  assert.equal(await (await pedir(s.base, `/${b[sticker].snd}`, s)).text(), 'ogg');
  assert.equal(await (await pedir(s.base, `/${b[imagen].img}`, s)).text(), 'jpg');
  assert.equal((await pedir(s.base, `/media/s/${ajeno}`, s)).status, 404, 'solo sirve archivos baneados');

  // Global con una excepción
  await cambiar(s, d => { d.bans.find(x => x.id === sticker).off = [G2]; });
  assert.equal(StickerBans.entradaEn(G2, sticker), null);
  assert.ok(StickerBans.entradaEn(G1, sonido));
  // De todos los grupos a la comunidad y un grupo, con advertencia
  const r = await cambiar(s, d => { Object.assign(d.bans.find(x => x.id === sticker), { all: false, com: [COM], g: [G1], off: [], warn: true }); });
  b = de((await r.json()).S);
  assert.deepEqual([b[sticker].all, b[sticker].com, b[sticker].g, b[sticker].off, b[sticker].warn], [false, [COM], [G1], [], true]);
  assert.equal(StickerBans.entradaEn(G2, sticker), null);
  // Desbanear todo
  await cambiar(s, d => { d.bans = []; });
  assert.equal(StickerBans.todosLosBaneados().size + ImageBans.todosLosBaneados().size, 0);
});

test('las alertas muestran quién avisa a quién y se pueden cambiar', async () => {
  const Alertas = require('../lib/alertas');
  Alertas.setActivo(G1, false);
  const s = await sesion();
  let S = await leer(s);
  assert.deepEqual([S.alertas, S.comunidades, S.categorias.length], [{ destino: '', comunidades: [] }, [{ id: COM, name: 'Comu' }], 10]);
  const r = await cambiar(s, (d, g) => { d.alertas = { destino: G2, comunidades: [COM] }; g.silent = ['foto', 'nombre']; });
  assert.equal(r.status, 200, await r.clone().text());
  S = (await r.json()).S;
  assert.deepEqual([S.alertas, S.groups.find(g => g.id === G1).silent], [{ destino: G2, comunidades: [COM] }, ['foto', 'nombre']]);

  // El bot reparte los avisos con lo que se guardó
  const { WAMessageStubType: T } = require('@whiskeysockets/baileys');
  const avisos = [];
  const bot = { ...sock, groupMetadata: async id => (await sock.groupFetchAllParticipating())[id], groupInviteCode: async () => 'x', sendMessage: async jid => { avisos.push(jid); } };
  const evento = tipo => Alertas.procesar(bot, { messageStubType: tipo, key: { remoteJid: G1, participant: '5@lid' }, messageStubParameters: ['on'] });
  await evento(T.GROUP_CHANGE_ANNOUNCE);
  await evento(T.GROUP_CHANGE_ICON);
  assert.deepEqual(avisos, [G2]);

  assert.equal((await cambiar(s, d => { d.alertas.destino = 'x@g.us'; })).status, 400);
  assert.equal((await cambiar(s, d => { d.alertas.comunidades = ['x@g.us']; })).status, 400);
  assert.equal((await cambiar(s, (d, g) => { g.silent.push('inventado'); })).status, 400);
  assert.equal((await cambiar(s, (d, g) => { d.alertas = { destino: '', comunidades: [] }; g.silent = []; })).status, 200);
  assert.deepEqual([Alertas.reparto(), Alertas.silenciadas(G1)], [{ destino: '', comunidades: [] }, []]);
});

test('las analíticas cuentan mensajes, comandos y fallos', async () => {
  for (const t of ['hola', '!kick', '!expulsar x', '!noexiste', '!menu']) Historial.registrar(G1, 'Ana', t);
  Historial.registrar(G2, 'Bot', 'respuesta');
  Historial.registrar('7@g.us', 'Eva', 'grupo del que salió el bot');
  Analiticas.anotarFallo('saori', new Error('se cayó'));
  const s = await sesion();
  const a = await (await pedir(s.base, '/api/analiticas?dias=7', s)).json();
  assert.deepEqual([a.mensajes, a.comandos, a.personas, a.bot], [7, 3, 2, 1]);
  assert.deepEqual(a.top, [['kick', 2], ['menu', 1]]);
  assert.deepEqual(a.grupos, [['Uno <b>', 5], ['Dos', 1]]);
  assert.equal(a.dias.length, 1);
  assert.equal(a.dias[0][1], 7);
  assert.equal(a.horas.reduce((x, y) => x + y), 7);
  const e = await (await pedir(s.base, '/api/estado', s)).json();
  assert.deepEqual([e.bot, e.totalFallos, e.fallos[0].c, e.fallos[0].m], [true, 1, 'saori', 'se cayó']);
});

test('reiniciar y olvidar solo aceptan lo previsto', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let reinicios = 0;
  const original = Panel.reiniciar;
  Panel.reiniciar = () => { reinicios++; };
  t.after(() => { Panel.reiniciar = original; });
  const s = await sesion();
  const accion = datos => pedir(s.base, '/api/accion', { ...s, datos });
  assert.equal((await accion({ a: 'otra' })).status, 400);
  assert.equal((await accion({ a: 'olvidar', grupo: 'x@g.us' })).status, 400);
  assert.equal((await accion({ a: 'olvidar', grupo: G1 })).status, 200);
  assert.equal((await accion({ a: 'reiniciar' })).status, 200);
  t.mock.timers.tick(500);
  assert.equal(reinicios, 1);
});

test('!panel solo contesta a la dueña principal y manda el enlace por privado', async t => {
  const respuestas = [];
  const ctx = { sock, groupJid: G1, senderJid: '5@lid', senderPn: '573005550199@s.whatsapp.net', args: [], reply: async c => respuestas.push(c.text) };
  enviados.length = 0;
  await comando.run(ctx);
  assert.match(respuestas[0], /Solo la dueña principal/);
  assert.equal(enviados.length, 0);
  const { esPrincipalVerdadera } = U;
  U.esPrincipalVerdadera = () => true;
  const { esPrincipalReal } = U;
  U.esPrincipalReal = () => true;
  t.after(() => Object.assign(U, { esPrincipalVerdadera, esPrincipalReal }));
  await comando.run(ctx);
  assert.equal(enviados[0][0], ctx.senderPn);
  assert.match(enviados[0][1].text, /#clave=[0-9a-f]{48}/);
  assert.ok(respuestas.every(r => !r.includes('clave=')), 'el enlace nunca sale en el grupo');
});
