require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const leer = require('./leer-mensaje');
const { EventEmitter } = require('node:events');
const { proto } = require('@whiskeysockets/baileys');
const sharp = require('sharp');
require('../lib/tunel').abrirTunel = async (puerto, ruta) => ({ url: `http://127.0.0.1:${puerto}${ruta}`, proceso: new EventEmitter(), cerrar() {} });
const U = require('../lib/utils');
const A = require('../lib/administracion');
const Sitio = require('../lib/administracion-sitio');
const Encuestas = require('../lib/encuestaimg-sitio');
const Mutes = require('../lib/mutes');
const Warns = require('../lib/warns');
const BanBot = require('../lib/banbot');
const WarnLimit = require('../lib/warnlimit');
const StickerBans = require('../lib/stickerbans');
const Nombres = require('../lib/nombres');
const Scheduler = require('../lib/scheduler');
const comando = require('../plugins/administracion');

U.activarDuenaPrincipal('100@s.whatsapp.net');
Sitio.opciones.pausaMs = 0;
// [número, LID]. EVA tiene por número las mismas cifras que el LID de ANA.
const ANA = ['521111@s.whatsapp.net', '9001@lid'], BETO = ['521222@s.whatsapp.net', '9002@lid'], CARO = ['521333@s.whatsapp.net', '9003@lid'];
const EVA = ['9001@s.whatsapp.net', '9009@lid'], DUENA = ['100@s.whatsapp.net', '9000@lid'], BOT = ['999@s.whatsapp.net', '9999@lid'];
const COM = '10@g.us', AVISOS = '11@g.us', HIJO = '12@g.us', SUELTO = '20@g.us', AJENO = '30@g.us';
const p = ([pn, lid], admin = null) => ({ id: lid, phoneNumber: pn, admin });

let sock, hecho;
function preparar() {
  const g = (id, subject, participants, x = {}) => ({ id, subject, participants, creation: 1700000000, ...x });
  const grupos = Object.fromEntries([
    g(COM, 'Club', [p(ANA, 'superadmin'), p(BOT, 'admin'), p(BETO), p(CARO)], { isCommunity: true }),
    g(AVISOS, 'Club avisos', [p(ANA, 'admin'), p(BOT, 'admin'), p(BETO), p(CARO)], { linkedParent: COM, isCommunityAnnounce: true, announce: true }),
    g(HIJO, 'Charla', [p(BETO, 'admin'), p(CARO), p(DUENA), p(BOT, 'admin'), p(EVA)], { linkedParent: COM }),
    g(SUELTO, 'Suelto', [p(BETO, 'superadmin'), p(CARO), p(BOT)]),
    g(AJENO, 'Ajeno', [p(CARO, 'admin'), p(ANA), p(BETO), p(BOT, 'admin')]),
  ].map(x => [x.id, x]));
  hecho = [];
  const anota = n => async (...a) => { hecho.push([n, ...a]); };
  const gente = n => async (id, js, a) => { hecho.push([n, id, js, a]); return js.map(jid => ({ status: '200', jid })); };
  sock = {
    grupos, user: { id: '999:1@s.whatsapp.net', lid: '9999:1@lid' }, privados: [],
    groupFetchAllParticipating: async () => structuredClone(grupos),
    groupMetadata: async id => { if (!grupos[id]) throw new Error('forbidden'); return structuredClone(grupos[id]); },
    groupParticipantsUpdate: gente('gente'), communityParticipantsUpdate: gente('comunidad'), groupRequestParticipantsUpdate: gente('solicitud'),
    groupRequestParticipantsList: async () => [{ jid: '9050@lid', phone_number: '521999@s.whatsapp.net', request_method: 'InviteLink', request_time: '1700000000' }],
    onWhatsApp: async (...js) => js.map(jid => ({ exists: true, jid })), groupInviteCode: async () => 'ABC', groupRevokeInvite: async () => 'NUEVO',
    sendMessage: async (id, c) => { hecho.push(['mensaje', id, c]); },
    ...Object.fromEntries(['groupSettingUpdate', 'groupUpdateSubject', 'groupUpdateDescription', 'groupMemberAddMode', 'groupJoinApprovalMode', 'groupToggleEphemeral', 'updateProfilePicture'].map(n => [n, anota(n)])),
    getUSyncDevices: async ([jid]) => [{ jid }], assertSessions: async () => {},
    signalRepository: { encryptMessage: async ({ jid, data }) => ({ type: 'msg', ciphertext: { jid, data } }) },
    sendNode: async n => {
      const { jid, data } = n.content[0].content;
      sock.privados.push([jid, leer(proto.Message.decode(data.subarray(0, data.length - data.at(-1))))]);
    },
  };
  Sitio.preparar(new Map([['menu', { name: 'menu', categorias: [] }]]), () => sock);
  Encuestas.preparar(() => sock);
  A.olvidarLista();
}
test.beforeEach(preparar);
test.afterEach(() => { Sitio.cerrar(); Encuestas.cerrar(); });

async function escribir([pn, lid], ...args) {
  const grupo = []; sock.privados = [];
  await comando.run({ sock, msg: { pushName: 'Quien sea' }, groupJid: HIJO, senderJid: lid, senderPn: pn, args, reply: async c => grupo.push(c.text) });
  return { grupo, privados: sock.privados };
}
const enlaceDe = r => /http\S+/.exec(r.privados[0][1])[0];
async function abrir(enlace) {
  const [base, clave] = enlace.split('/#clave=');
  const r = await fetch(`${base}/api/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave }) });
  const set = r.headers.get('set-cookie') || '', cookie = set.split(';')[0];
  const pedir = async (ruta, cuerpo, cab = {}) => {
    const x = await fetch(`${base}/${ruta}`, { method: cuerpo ? 'POST' : 'GET', body: cuerpo && (Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo)), headers: { 'X-Panel': '1', Cookie: cookie, ...cab } });
    const t = await x.text();
    try { return [x.status, JSON.parse(t)]; } catch { return [x.status, t]; }
  };
  return { status: r.status, set, pedir, hacer: (id, a, d = {}) => pedir(`api/accion?id=${id}`, { a, ...d }), codigo: async () => (await pedir('api/estado'))[1].codigo };
}
async function sesion(quien) {
  const s = await abrir(enlaceDe(await escribir(quien)));
  await escribir(quien, await s.codigo());
  assert.equal((await s.pedir('api/estado'))[1].confirmada, true);
  return s;
}
const RUTAS = ['inicio', `grupo?id=${HIJO}`, `comunidad?id=${COM}`, `solicitudes?id=${HIJO}`, `actividad?id=${HIJO}`, `baneados?id=${HIJO}`, `registro?id=${HIJO}`];

test('quien no es admin no recibe enlace, y el de un admin solo lo ve esa persona', async () => {
  const no = await escribir(CARO.map((x, i) => EVA[i]));
  assert.match(no.grupo[0], /No eres admin/);
  assert.equal(no.privados.length, 0);
  const si = await escribir(ANA);
  assert.deepEqual(si.privados.map(x => x[0]), [ANA[1]]);
  assert.match(si.privados[0][1], /1 comunidad con 2 grupos/);
  assert.match(si.privados[0][1], /Este mensaje solo lo puedes ver tú$/);
  assert.ok(si.grupo.every(t => !/http/.test(t)));
  assert.doesNotMatch(enlaceDe(si), /521111|9001/);
});

test('tener el enlace no basta: sin el código escrito desde la misma cuenta no se ve ni se hace nada', async () => {
  const s = await abrir(enlaceDe(await escribir(ANA)));
  assert.match(s.set, /^__Host-administracion=[0-9a-f]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
  const codigo = await s.codigo();
  assert.match(codigo, /^\d{6}$/);
  const cerrado = async () => {
    for (const r of RUTAS) assert.equal((await s.pedir(`api/${r}`))[0], 403, r);
    assert.equal((await s.hacer(HIJO, 'expulsar', { personas: [CARO[1]] }))[0], 403);
    assert.equal((await s.pedir(`api/guardar?id=${HIJO}`, { despues: { on: { antilink: true } } }))[0], 403);
    assert.equal((await s.pedir(`api/foto?id=${HIJO}`, Buffer.from('x')))[0], 403);
  };
  await cerrado();
  // Otra persona escribe el código: ni otro admin ni alguien cuyo número tiene las cifras del LID de Ana
  assert.match((await escribir(BETO, codigo)).grupo[0], /No tienes ninguna página/);
  assert.match((await escribir(EVA, codigo)).grupo[0], /No tienes ninguna página/);
  await cerrado();
  assert.equal(hecho.length, 0);
  const ok = await escribir(ANA, codigo);
  assert.equal(ok.privados[0][0], ANA[1]);
  assert.match(ok.privados[0][1], /Página confirmada/);
  assert.equal((await s.pedir('api/inicio'))[0], 200);
});

test('un código de otra página no la abre, y probar códigos la cierra', async () => {
  const ana = await abrir(enlaceDe(await escribir(ANA))), beto = await abrir(enlaceDe(await escribir(BETO)));
  const suyo = await beto.codigo(); let mio = await ana.codigo();
  if (suyo === mio) mio = (await ana.pedir('api/codigo', {}))[1].codigo;
  assert.match((await escribir(ANA, suyo)).grupo[0], /no es el de tu página/);
  assert.equal((await ana.pedir('api/inicio'))[0], 403);
  assert.equal((await beto.pedir('api/inicio'))[0], 403);
  const malo = mio === '000000' ? '111111' : '000000';
  for (let i = 0; i < 3; i++) await escribir(ANA, malo);
  assert.match((await escribir(ANA, malo)).grupo[0], /cerré la página/);
  assert.equal((await ana.pedir('api/estado'))[0], 401);
  assert.match((await escribir(ANA, mio)).grupo[0], /No tienes ninguna página/);
});

test('pedir otro enlace o abrirlo dos veces no molesta hasta confirmar; al confirmar se cierra lo demás', async () => {
  const s = await sesion(ANA);
  const uno = enlaceDe(await escribir(ANA)), dos = enlaceDe(await escribir(ANA));
  assert.equal((await s.pedir('api/inicio'))[0], 200, 'la página confirmada sigue mientras no se confirme otra');
  const a = await abrir(uno), b = await abrir(uno), n = await abrir(dos);
  assert.deepEqual([a.status, b.status, n.status], [200, 200, 200]);
  for (const x of [a, b, n]) { await x.codigo(); assert.equal((await x.pedir('api/inicio'))[0], 403, 'abrirlo no da acceso'); }
  await escribir(ANA, await n.codigo());
  assert.equal((await n.pedir('api/inicio'))[0], 200);
  for (const x of [s, a, b]) assert.equal((await x.pedir('api/inicio'))[0], 401);
  for (const e of [uno, dos]) assert.equal((await abrir(e)).status, 401, 'confirmada una, los enlaces mueren');
  assert.equal((await n.pedir('api/inicio', null, { Cookie: '' }))[0], 401);
  assert.equal((await n.pedir(`api/accion?id=${HIJO}`, { a: 'cerrar' }, { 'X-Panel': '' }))[0], 403);
  assert.match((await escribir(ANA, 'salir')).grupo[0], /Cerré/);
  assert.equal((await n.pedir('api/inicio'))[0], 401);
});

test('abrir muchas veces un enlace no acumula páginas ni echa la confirmada', async () => {
  const s = await sesion(ANA), enlace = enlaceDe(await escribir(ANA));
  const xs = []; for (let i = 0; i < 7; i++) xs.push(await abrir(enlace));
  const vivas = []; for (const x of xs) vivas.push((await x.pedir('api/estado'))[0]);
  assert.deepEqual(vivas, [401, 401, 200, 200, 200, 200, 200]);
  assert.equal((await s.pedir('api/inicio'))[0], 200);
});

test('el rastro dice en qué paso se quedó cada quien, sin enlaces ni códigos', async t => {
  const lineas = []; t.mock.method(console, 'log', x => lineas.push(String(x)));
  const enlace = enlaceDe(await escribir(BETO)), [base, clave] = enlace.split('/#clave=');
  const cab = { 'X-Panel': '1', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile' };
  const r = await fetch(`${base}/api/entrar`, { method: 'POST', headers: cab, body: JSON.stringify({ clave }) });
  const e = await (await fetch(`${base}/api/estado`, { headers: { ...cab, Cookie: r.headers.get('set-cookie').split(';')[0] } })).json();
  await fetch(`${base}/api/estado`, { headers: cab });
  await escribir(BETO, e.codigo);
  const todo = lineas.filter(l => l.startsWith('[ADMINISTRACION]')).join('\n');
  for (const re of [/\(…1222\) pidió un enlace/, /abrió el enlace · Chrome 120 en Android/, /ve su código/, /Alguien llegó sin sesión/, /confirmó su página/]) assert.match(todo, re);
  assert.ok(!todo.includes(clave) && !todo.includes(e.codigo) && !todo.includes('521222') && !todo.includes('http'));
});

test('la comunidad sale con sus grupos dentro; quien no la administra solo ve sus grupos', async () => {
  const ana = (await (await sesion(ANA)).pedir('api/inicio'))[1];
  assert.deepEqual(ana.comunidades.map(c => [c.id, c.name, c.grupos.map(g => g.id)]), [[COM, 'Club', [AVISOS, HIJO]]]);
  assert.deepEqual(ana.grupos, [], 'en AJENO es miembro, no admin');
  const beto = (await (await sesion(BETO)).pedir('api/inicio'))[1];
  assert.deepEqual(beto.comunidades, []);
  assert.deepEqual(beto.grupos.map(g => g.id), [HIJO, SUELTO]);
});

test('nadie llega a un grupo que no administra, ni a acciones de comunidad siendo admin de un grupo', async () => {
  const beto = await sesion(BETO);
  for (const id of [AJENO, COM, AVISOS, '77@g.us', '', '__proto__']) {
    for (const r of ['grupo', 'comunidad', 'solicitudes', 'actividad', 'baneados', 'registro']) assert.equal((await beto.pedir(`api/${r}?id=${id}`))[0], 403, `${r} ${id}`);
    assert.equal((await beto.hacer(id, 'nombre', { texto: 'x' }))[0], 403);
    assert.equal((await beto.pedir(`api/guardar?id=${id}`, { despues: {} }))[0], 403);
    assert.equal((await beto.pedir(`api/foto?id=${id}`, Buffer.from('x')))[0], 403);
  }
  assert.equal((await beto.hacer(HIJO, 'todos', { cerrar: true }))[0], 400);
  assert.equal((await beto.hacer(HIJO, 'constructor'))[0], 400);
  assert.equal(hecho.length, 0);
  const ana = await sesion(ANA);
  assert.equal((await ana.pedir(`api/grupo?id=${HIJO}`))[0], 200, 'admin de la comunidad, aunque no lo sea del grupo');
  assert.equal((await ana.pedir(`api/grupo?id=${AJENO}`))[0], 403);
});

test('al dejar de ser admin se pierde el acceso en la siguiente petición', async () => {
  const beto = await sesion(BETO);
  assert.equal((await beto.pedir(`api/grupo?id=${HIJO}`))[0], 200);
  sock.grupos[HIJO].participants[0].admin = null;
  const r = await beto.hacer(HIJO, 'expulsar', { personas: [CARO[1]] });
  assert.deepEqual([r[0], r[1].fuera], [403, true]);
  assert.equal(hecho.length, 0);
  assert.deepEqual((await beto.pedir('api/inicio'))[1].grupos.map(g => g.id), [SUELTO], 'desaparece de la lista en el acto');
  sock.grupos[SUELTO].participants[0].admin = null;
  A.olvidarLista();
  assert.equal((await beto.pedir('api/inicio'))[0], 401);
  assert.equal((await beto.pedir('api/estado'))[0], 401);
  // Si WhatsApp no contesta, tampoco hay permiso
  const ana = await sesion(ANA);
  sock.groupMetadata = async () => { throw new Error('timeout'); };
  assert.equal((await ana.hacer(COM, 'nombre', { texto: 'x' }))[0], 403);
  assert.equal(hecho.length, 0);
});

test('acciones sobre personas, con las protecciones de los comandos', async () => {
  const beto = await sesion(BETO);
  const mal = async (a, d, re) => { const r = await beto.hacer(HIJO, a, d); assert.equal(r[0], 400, a); assert.match(r[1].error, re); };
  for (const a of ['expulsar', 'quitaradmin', 'silenciar', 'banbot', 'advertir', 'borrar']) {
    await mal(a, { personas: [BETO[1]] }, /a ti/);
    await mal(a, { personas: [BOT[1]] }, /al bot/);
    await mal(a, { personas: [DUENA[1]] }, /dueña del bot/);
    await mal(a, { personas: [BETO[0]] }, /ya no está/);
  }
  await mal('expulsar', { personas: ['9050@lid'] }, /ya no está/);
  await mal('expulsar', {}, /Elige/);
  assert.equal(hecho.length, 0);
  assert.equal((await beto.hacer(HIJO, 'expulsar', { personas: [CARO[1]] }))[0], 200);
  assert.deepEqual(hecho.pop(), ['gente', HIJO, [CARO[1]], 'remove']);
  sock.grupos[HIJO].participants.find(x => x.id === EVA[1]).admin = 'admin';
  await mal('silenciar', { personas: [EVA[1]] }, /es admin/);
  assert.equal((await beto.hacer(HIJO, 'silenciar', { personas: [CARO[1]], tiempo: '1h' }))[0], 200);
  assert.ok(Mutes.estaMuteado(HIJO, CARO[1]));
  assert.equal((await beto.hacer(HIJO, 'hablar', { persona: CARO[1] }))[0], 200);
  assert.ok(!Mutes.estaMuteado(HIJO, CARO[1]));
  await mal('silenciar', { personas: [CARO[1]], tiempo: '99999d' }, /tiempo/);
  await beto.hacer(HIJO, 'advertir', { personas: [CARO[1]] });
  assert.equal(Warns.obtener(HIJO, CARO[1]), 1);
  await beto.hacer(HIJO, 'perdonar', { personas: [CARO[1]] });
  assert.equal(Warns.obtener(HIJO, CARO[1]), 0);
  await beto.hacer(HIJO, 'banbot', { personas: [CARO[1]] });
  assert.ok(BanBot.buscar(HIJO, null, CARO[0]));
  await beto.hacer(HIJO, 'unbanbot', { persona: CARO[1] });
  assert.ok(!BanBot.buscar(HIJO, null, CARO[0]));
  const reg = (await beto.pedir(`api/registro?id=${HIJO}`))[1];
  assert.match(reg.at(-1).x, /Expulsó a/);
  assert.match(reg[0].n, /\(…1222\)$/);
});

test('al staff se le puede expulsar aunque sea admin; a la dueña del bot, nunca', async t => {
  const n = id => U.userNum(id), roles = ['owner', 'vip', 'tester']; t.after(() => roles.forEach(r => U.quitarRol(r, [n(EVA[0])])));
  const eva = sock.grupos[HIJO].participants.find(x => x.id === EVA[1]); eva.admin = 'admin'; const beto = await sesion(BETO);
  for (const rol of roles) {
    U.darRol(rol, [n(EVA[0])]); assert.ok(U.isBotOwner(EVA[0]), rol);
    for (const a of ['silenciar', 'quitaradmin', 'banbot']) assert.match((await beto.hacer(HIJO, a, { personas: [EVA[1]] }))[1].error, /staff/, 'lo demás sigue protegido');
    const m = (await beto.pedir(`api/grupo?id=${HIJO}`))[1].miembros; assert.deepEqual([m.find(x => x.id === EVA[1]).staff, m.find(x => x.id === EVA[1]).fija, m.find(x => x.id === DUENA[1]).fija], [true, undefined, true]);
    assert.equal((await beto.hacer(HIJO, 'expulsar', { personas: [EVA[1]] }))[0], 200, rol); assert.deepEqual(hecho.pop(), ['gente', HIJO, [EVA[1]], 'remove']); U.quitarRol(rol, [n(EVA[0])]);
  }
  // ni sola, ni entre varias, ni si WhatsApp solo da su LID
  for (const personas of [[DUENA[1]], [CARO[1], DUENA[1]]]) assert.match((await beto.hacer(HIJO, 'expulsar', { personas }))[1].error, /dueña del bot/);
  const d = sock.grupos[HIJO].participants.find(x => x.id === DUENA[1]); delete d.phoneNumber; sock.signalRepository.lidMapping = { getPNForLID: async () => DUENA[0] };
  assert.match((await beto.hacer(HIJO, 'expulsar', { personas: [DUENA[1]] }))[1].error, /dueña del bot/); assert.equal(hecho.length, 0);
});

test('acciones de grupo y de comunidad', async () => {
  const beto = await sesion(BETO);
  assert.match((await beto.hacer(SUELTO, 'cerrar'))[1].error, /bot no es admin/);
  await beto.hacer(HIJO, 'cerrar'); assert.deepEqual(hecho.pop(), ['groupSettingUpdate', HIJO, 'announcement']);
  assert.match((await beto.hacer(HIJO, 'abrir', { tiempo: '1h30m' }))[1].r, /1 hora y 30 minutos/);
  assert.ok((await beto.pedir(`api/grupo?id=${HIJO}`))[1].pendientes.open > Date.now());
  assert.equal((await beto.hacer(HIJO, 'cancelar', { que: 'open' }))[0], 200);
  await beto.hacer(HIJO, 'ajuste', { que: 'aprobacion', valor: true }); assert.deepEqual(hecho.pop(), ['groupJoinApprovalMode', HIJO, 'on']);
  assert.equal((await beto.hacer(HIJO, 'ajuste', { que: 'efimeros', valor: 5 }))[0], 400);
  assert.equal((await beto.hacer(HIJO, 'enlace'))[1].enlace, 'https://chat.whatsapp.com/ABC');
  assert.equal((await beto.hacer(HIJO, 'agregar', { numeros: '+52 199 9888 777' }))[0], 200);
  assert.match((await beto.hacer(HIJO, 'agregar', { numeros: '521999888777' }))[1].error, /Espera/);
  assert.equal((await beto.hacer(HIJO, 'solicitud', { personas: ['9050@lid'], aceptar: true }))[0], 200);
  assert.deepEqual(hecho.pop(), ['solicitud', HIJO, ['9050@lid'], 'approve']);
  assert.equal((await beto.hacer(HIJO, 'solicitud', { personas: [CARO[1]], aceptar: true }))[0], 400);
  await beto.hacer(HIJO, 'aviso', { texto: 'Hola', mencionar: true });
  const [, , m] = hecho.pop();
  assert.match(m.text, /Enviado por @9002$/, 'firmado por quien lo manda');
  assert.equal(m.mentions.length, 5);
  assert.equal((await beto.pedir(`api/foto?id=${HIJO}`, Buffer.from('no soy una foto')))[0], 400);
  assert.equal((await beto.pedir(`api/foto?id=${HIJO}`, await sharp({ create: { width: 90, height: 40, channels: 3, background: 'red' } }).png().toBuffer()))[0], 200);
  assert.deepEqual(hecho.pop().slice(0, 2), ['updateProfilePicture', HIJO]);

  const ana = await sesion(ANA);
  const c = (await ana.pedir(`api/comunidad?id=${COM}`))[1];
  assert.equal(c.miembros.find(x => x.id === BETO[1]).a, 0, 'admin de un grupo no es admin de la comunidad');
  assert.ok(c.miembros.some(x => x.id === EVA[1]), 'salen los de todos sus grupos');
  assert.equal((await ana.hacer(COM, 'expulsar', { personas: [DUENA[1]] }))[0], 400);
  await ana.hacer(COM, 'expulsar', { personas: [CARO[1]] }); assert.deepEqual(hecho.pop(), ['comunidad', COM, [CARO[1]], 'remove']);
  await ana.hacer(COM, 'silenciar', { personas: [CARO[1]] });
  assert.ok(Mutes.estaMuteado(HIJO, CARO[1], Date.now(), COM) && Mutes.estaMuteado(HIJO, CARO[0], Date.now(), COM));
  assert.equal((await ana.pedir(`api/comunidad?id=${COM}`))[1].miembros.find(x => x.id === CARO[1]).m, 0);
  await ana.hacer(COM, 'hablar', { persona: CARO[1] });
  assert.ok(!Mutes.estaMuteado(HIJO, CARO[0], Date.now(), COM));
  await ana.hacer(COM, 'todos', { cerrar: true });
  assert.deepEqual(hecho.filter(x => x[0] === 'groupSettingUpdate').at(-1), ['groupSettingUpdate', HIJO, 'announcement']);
});

test('ajustes del bot: solo los que un admin puede tocar y solo en su grupo', async () => {
  const beto = await sesion(BETO);
  const { bot } = (await beto.pedir(`api/grupo?id=${HIJO}`))[1];
  assert.deepEqual(Object.keys(bot.on).filter(k => ['pclub', 'audio'].includes(k)), []);
  const r = await beto.pedir(`api/guardar?id=${HIJO}`, {
    antes: bot,
    despues: { ...bot, id: AJENO, on: { ...bot.on, antispam: true, pclub: true, audio: true }, words: ['spam'], warns: { limit: 1, mod: '521999', stickers: true }, block: ['menu'], muted: ['521999'], times: [['cierre', '22:00', '', '']] },
  });
  assert.equal(r[0], 200);
  const despues = (await beto.pedir(`api/grupo?id=${HIJO}`))[1].bot;
  assert.deepEqual([despues.on.antispam, despues.words, despues.times.length], [true, ['spam'], 1]);
  assert.equal(require('../lib/pclub').activo(HIJO), false);
  assert.deepEqual([WarnLimit.obtener(HIJO).limite, U.blockedCmds[HIJO], U.groupBannedWords[AJENO]], [undefined, undefined, undefined]);
  // Borrar un horario de otro grupo por su id no funciona
  const otro = Scheduler.add({ groupJid: AJENO, action: 'cierre', time: '10:00' });
  await beto.pedir(`api/guardar?id=${HIJO}`, { antes: { times: [['cierre', '10:00', '', '', otro.id]] }, despues: { times: [] } });
  assert.equal(Scheduler.listFor(AJENO).length, 1);
  assert.equal((await beto.pedir(`api/guardar?id=${HIJO}`, { antes: {}, despues: { auto: [5] } }))[0], 400);
});

test('lo prohibido se ve y se permite solo en el grupo; el registro no sale a otros', async () => {
  const h = 'a'.repeat(64), otro = 'b'.repeat(64);
  StickerBans.banearGlobal([h], true); StickerBans.banearGrupo(AJENO, [otro], true);
  const beto = await sesion(BETO);
  assert.deepEqual((await beto.pedir(`api/baneados?id=${HIJO}`))[1].map(b => b.id), [h]);
  assert.equal((await beto.hacer(HIJO, 'desbanear', { id: otro }))[0], 400);
  assert.equal((await beto.hacer(HIJO, 'desbanear', { id: h }))[0], 200);
  assert.ok(StickerBans.alcance([h]).global, 'sigue prohibido en los demás');
  assert.equal((await beto.pedir(`api/baneados?id=${HIJO}`))[1][0].off, true);
  assert.equal((await beto.pedir(`media/s/${otro}?id=${HIJO}`))[0], 404);
  assert.deepEqual((await beto.pedir(`api/registro?id=${SUELTO}`))[1], []);
  const pagina = (await beto.pedir(''))[1];
  assert.doesNotMatch(pagina, /api\/roles|reiniciar'|521\d{3}@/);
});

test('un nombre con código no rompe la respuesta y las prisas se frenan', async () => {
  Nombres.registrar([CARO[1]], '<img src=x onerror=alert(1)>');
  const beto = await sesion(BETO);
  assert.equal((await beto.pedir(`api/grupo?id=${HIJO}`))[1].miembros.find(m => m.id === CARO[1]).n, '<img src=x onerror=alert(1)>');
  let ultimo;
  for (let i = 0; i < 95; i++) ultimo = await beto.pedir('api/estado');
  assert.match(ultimo[1].error, /muy rápido/);
});

test('encuestas con imágenes: cada quien solo a sus grupos, con sus fotos y sin rastro antes de enviarlas', async () => {
  const foto = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#0af' } }).png().toBuffer();
  const orden = async ([pn, lid]) => { const grupo = []; sock.privados = []; await require('../plugins/encuestaimg').run({ sock, msg: { pushName: 'X' }, groupJid: HIJO, senderJid: lid, senderPn: pn, args: ['lo', 'que', 'sea'], reply: async c => grupo.push(c.text) }); return { grupo, privados: sock.privados }; };
  assert.match((await orden(EVA)).grupo[0], /son para los admins/);
  const pedido = await orden(BETO);
  assert.deepEqual(pedido.privados.map(x => x[0]), [BETO[1]]);
  assert.ok(pedido.grupo.every(x => !/http/.test(x)));
  assert.match(pedido.privados[0][1], /Encuesta con imágenes[\s\S]*puedes en 2\)/);
  const beto = await abrir(enlaceDe(pedido));
  const datos = (f, x = {}) => ({ pregunta: ' ¿Quién\ngana? ', opciones: [{ nombre: 'Saori', foto: 'p0' }, { nombre: 'Mi foto', foto: f }], ...x });
  assert.match(beto.set, /^__Host-encuestas=/);
  assert.equal((await abrir(enlaceDe(pedido))).status, 401, 'el enlace sirve una vez');
  assert.deepEqual((await beto.pedir('api/inicio'))[1].grupos.map(g => g.id).sort(), [HIJO, SUELTO]);
  // Entrar aquí sin código no abre nada de la administración
  for (const r of [...RUTAS.slice(1), 'estado']) assert.equal((await beto.pedir(`api/${r}`))[0], 404, r);
  assert.equal((await beto.hacer(HIJO, 'expulsar', { personas: [CARO[1]] }))[0], 404);
  const admin = new URL(enlaceDe(await escribir(BETO))).origin;
  assert.equal((await fetch(`${admin}/api/inicio`, { headers: { Cookie: beto.set.split(';')[0].replace('encuestas', 'administracion') } })).status, 401);
  assert.equal((await beto.pedir('api/personaje?i=0'))[0], 200);
  for (const i of ['7', 'x', '__proto__', '']) assert.equal((await beto.pedir(`api/personaje?i=${i}`))[0], 404);
  assert.equal((await beto.pedir('api/foto', Buffer.from('nada')))[0], 400);
  const { foto: clave } = (await beto.pedir('api/foto', foto))[1];
  assert.equal(hecho.length, 0, 'preparar no manda nada al grupo');

  const enviar = (s, id, d) => s.pedir('api/enviar', { ...d, grupo: id });
  for (const id of [AJENO, COM, AVISOS, 'x', '']) assert.equal((await enviar(beto, id, datos(clave)))[0], 403, id);
  const o = (nombre, f = 'p1') => ({ nombre, foto: f });
  for (const x of [{ pregunta: ' ' }, { opciones: [o('A')] }, { opciones: [o('A'), o('a')] }, { opciones: [o('A'), o('B', 'otra')] }, { opciones: [o('A'), o('B', 'p9')] }, { opciones: Array.from({ length: 13 }, (_, i) => o(`n${i}`)) }, { opciones: [o('A'), null] }, { opciones: 'x' }]) assert.equal((await enviar(beto, HIJO, datos(clave, x)))[0], 400);
  assert.equal(hecho.length, 0);
  sock.sendMessage = async (id, c) => { hecho.push(['mensaje', id, c]); return { key: { id: 'E1' } }; };
  // Las fotos de una sesión no sirven en otra
  const ana = await abrir(enlaceDe(await orden(ANA)));
  assert.match((await enviar(ana, HIJO, datos(clave)))[1].error, /Falta la foto/);
  assert.equal((await enviar(ana, AVISOS, datos('p1')))[0], 400, 'en los avisos no');
  assert.equal((await enviar(ana, AJENO, datos('p1')))[0], 403);
  const r = await enviar(beto, HIJO, datos(clave));
  assert.equal(r[0], 200);
  assert.match(r[1].r, /enviada a Charla/);
  assert.deepEqual([hecho.length, new Set(hecho.map(h => h[1]))], [3, new Set([HIJO])]);
  assert.deepEqual([hecho[0][2].poll.name, hecho[0][2].poll.values], ['¿Quién gana?', ['Saori', 'Mi foto']]);
  assert.match((await enviar(beto, HIJO, datos('p1')))[1].error, /Espera/);
  assert.match((await enviar(beto, SUELTO, datos(clave)))[1].error, /Falta la foto/, 'las fotos se olvidan al enviar');
  assert.match(A.leerRegistro({ id: HIJO, metas: [] })[0].x, /encuesta con imágenes/);

  // La dueña, en un grupo donde no es admin: encuestas sí, administrar no
  const duena = await abrir(enlaceDe(await orden(DUENA)));
  const suyo = (await duena.pedir('api/inicio'))[1];
  assert.deepEqual(suyo.grupos.map(g => g.id), [HIJO]);
  await assert.rejects(A.permiso(sock, DUENA, HIJO), A.ErrorPermiso);
  assert.equal((await enviar(duena, SUELTO, datos('p1')))[0], 403, 'no está en ese grupo');
  assert.match((await enviar(duena, HIJO, datos('p1')))[1].error, /Espera/, 'llega hasta el final');
  // Quien deja de ser admin pierde el permiso en el momento
  sock.grupos[SUELTO].participants[0].admin = null;
  assert.equal((await enviar(beto, SUELTO, datos('p1')))[0], 403);
});
