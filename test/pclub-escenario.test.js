require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Dominio = require('../lib/dominio');
const Nombres = require('../lib/nombres');
const PClub = require('../lib/pclub');
const Sitio = require('../lib/pclub-sitio');
require('../plugins/miku');
const plugin = require('../plugins/pclub');

const { Escenario } = PClub;
const IA = require('../lib/pclub-escenario-ia');
const OGG = require('node:path').join(require('node:os').tmpdir(), `pclub-escenario-${process.pid}.ogg`);
test.before(() => require('node:child_process').execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=0.3', '-c:a', 'libopus', OGG]));
test.after(() => require('node:fs').rmSync(OGG, { force: true }));
const YO = '1@s.whatsapp.net', ASH = '22@lid';
const datos = {
  contexto: 'Una boda en la playa', entran: 'nombre', horas: 3,
  papeles: [{ personaje: 'Saori', papel: 'presenta la boda' }, { personaje: 'Hatsune Miku', papel: 'invitada' }],
  personas: [{ nombre: 'Ashley', papel: 'se casa', ids: [ASH] }, { nombre: 'Punky', papel: 'se casa' }],
};
const montar = (grupo, cambios = {}) => { PClub.cambiarActivo(grupo, true); const e = Escenario.validar({ ...datos, ...cambios }); assert.ok(!e.error, e.error); Escenario.poner(grupo, e); };
function charla(grupo, respuesta) {
  const textos = [], entradas = [];
  const ctx = { sock: {}, msg: null, groupJid: grupo, reply: async m => { textos.push(m.text); return { key: { id: `${grupo}${textos.length}` } }; }, ia: async (s, e) => { assert.equal(s, IA.SISTEMA, 'sin la guía de la serie'); entradas.push(JSON.parse(e)); return typeof respuesta === 'function' ? respuesta() : respuesta; } };
  return { textos, entradas, ctx, dice: (senderJid, texto) => PClub.oirChat({ ...ctx, senderJid, texto }) };
}

test('todos los que se pueden elegir tienen su carácter', () => {
  for (const f of require('node:fs').readdirSync(`${__dirname}/../plugins`)) { try { require(`../plugins/${f}`); } catch {} }
  const faltan = [...Object.keys(PClub.PERSONAJES), ...PClub.DE_FUERA().map(v => v.nombre)].filter(n => !IA.CARACTER[n]);
  assert.deepEqual(faltan, []);
});

test('valida lo que llega de la página', () => {
  assert.match(Escenario.validar({ ...datos, contexto: ' ' }).error, /pasando/);
  assert.match(Escenario.validar({ ...datos, papeles: [] }).error, /personaje/);
  assert.match(Escenario.validar({ ...datos, papeles: [{ personaje: 'Goku' }] }).error, /no existe/);
  assert.match(Escenario.validar({ ...datos, papeles: [datos.papeles[0], datos.papeles[0]] }).error, /repetido/);
  assert.match(Escenario.validar({ ...datos, horas: 999 }).error, /dura/);
});

test('siguen el papel, se enteran del chat y solo habla el reparto', async () => {
  montar('boda@g.us');
  const c = charla('boda@g.us', 'Saori: ¡Que empiece!\nVanny: yo no estoy\nHatsune Miku: ¡Vivan!');
  assert.equal(await c.dice('5@s.whatsapp.net', 'qué nervios'), false);
  assert.equal(await c.dice(ASH, 'Saori, ¿empezamos ya?'), true);
  const [e] = c.entradas;
  assert.deepEqual(e.escenario.papeles[0], { personaje: 'Saori', papel: 'presenta la boda', caracter: IA.CARACTER.Saori });
  assert.equal(JSON.stringify(e.escenario).includes(ASH), false, 'los identificadores no salen del bot');
  assert.deepEqual(e.chat.map(x => x.mensaje), ['qué nervios']);
  assert.equal(e.autor, 'Ashley');
  assert.deepEqual(e.principales, ['Saori']);
  assert.equal(e.invitadas, undefined, 'su ficha hablaría de su mundo');
  assert.equal(c.textos[0], '*Saori:* ¡Que empiece!\n*Hatsune Miku:* ¡Vivan!');
  await PClub.responder({ ...c.ctx, senderJid: ASH, texto: 'acepto' });
  assert.equal(c.entradas[1].chat, undefined, 'no se le cuenta dos veces');
  assert.equal(c.entradas[1].conversacion[0].chat.length, 1);
});

test('si la IA los escribe seguidos, cada uno queda en su línea', async () => {
  montar('junto@g.us');
  const c = charla('junto@g.us', 'Saori: Busquen bien. Hatsune Miku: ¡Yo canto! Vanny: colada. Nota: ojo');
  await c.dice(ASH, 'Saori, ¿y los anillos?');
  assert.equal(c.textos[0], '*Saori:* Busquen bien.\n*Hatsune Miku:* ¡Yo canto!');
});

test('con audio hablan todos en una sola nota, sea cual sea el modo y aunque la IA deje líneas sueltas', async () => {
  montar('nota@g.us');
  PClub.cambiarModo('nota@g.us', 'solo');
  PClub.cambiarAudio('nota@g.us', true);
  const c = charla('nota@g.us', '(Suena la música)\nSaori: [feliz] ¡Vivan!\nque vivan mucho\n\nHatsune Miku: [triste] Ay');
  const enviados = [], dichos = [];
  await PClub.responder({
    ...c.ctx, senderJid: ASH, texto: 'acepto', reply: async m => { enviados.push(m); return { key: { id: 'n1' } }; },
    sintetizar: async r => { dichos.push([r.personaje, r.texto, r.emocion]); return require('node:fs').readFileSync(OGG); },
  });
  assert.equal(c.entradas[0].modo, 'voz_unida');
  assert.deepEqual(dichos, [['Saori', '¡Vivan! que vivan mucho', 'feliz'], ['Hatsune Miku', 'Ay', 'triste']]);
  assert.equal(enviados.length, 1);
  assert.ok(enviados[0].audio);
});

test('según lo elegido, esperan a que les hablen o se meten solos', async () => {
  montar('callado@g.us', { entran: 'llamadas' });
  const a = charla('callado@g.us', 'Saori: hola');
  assert.equal(await a.dice(ASH, 'Saori, hola'), false);
  montar('metido@g.us', { entran: 'solas' });
  const b = charla('metido@g.us', 'Saori: ¡chismes!');
  for (let i = 1; i < Escenario.CADA; i++) assert.equal(await b.dice('5@s.whatsapp.net', `m${i}`), false);
  assert.equal(await b.dice('5@s.whatsapp.net', 'último'), true);
  assert.equal(b.entradas[0].nadie_pregunta, true);
  assert.equal(b.entradas[0].chat.length, Escenario.CADA - 1);
  for (let i = 0; i < 20; i++) assert.equal(await b.dice('5@s.whatsapp.net', 'más'), false, 'hay una pausa entre veces');
});

test('si la IA falla, puede volver a intentarlo; apagado, no gasta', async () => {
  montar('falla@g.us');
  const c = charla('falla@g.us', () => { throw new Error('sin saldo'); });
  await assert.rejects(c.dice(ASH, 'Saori, hola'), /saldo/);
  assert.equal(Escenario.oir('falla@g.us', { autor: 'A', mensaje: 'x' }, true, Date.now() + 60000), true);
  PClub.cambiarActivo('falla@g.us', false);
  assert.equal(await c.dice(ASH, 'Saori, hola'), false);
});

test('se acaba solo, se puede cambiar sin olvidar y sobrevive al reinicio diario', async () => {
  montar('dura@g.us');
  const c = charla('dura@g.us', 'Saori: hola');
  await PClub.responder({ ...c.ctx, senderJid: ASH, texto: 'hola' });
  const { inicio } = Escenario.vivo('dura@g.us');
  montar('dura@g.us', { contexto: 'Ahora llueve en la boda' });
  assert.equal(Escenario.vivo('dura@g.us').inicio, inicio);
  PClub.reinicioDiario(Date.now() - 86400000);
  assert.equal(PClub.reinicioDiario(), true);
  await PClub.responder({ ...c.ctx, senderJid: ASH, texto: 'sigo' });
  assert.equal(c.entradas[1].conversacion.length, 1);
  assert.equal(Escenario.vivo('dura@g.us', Date.now() + 4 * 3600000), null);
  assert.equal(Escenario.guardado('dura@g.us').contexto, 'Ahora llueve en la boda', 'queda para otra vez');
  await PClub.responder({ ...c.ctx, ia: async (s, e) => { assert.equal(s, PClub.SISTEMA); c.entradas.push(JSON.parse(e)); return 'Saori: hola'; }, senderJid: ASH, texto: 'y ahora' });
  assert.equal(c.entradas[2].escenario, undefined);
  assert.deepEqual(c.entradas[2].conversacion, []);
});

test('si se termina mientras la IA piensa, no se manda nada', async () => {
  montar('corta@g.us');
  const c = charla('corta@g.us', () => { Escenario.terminar('corta@g.us'); return 'Saori: tarde'; });
  await c.dice(ASH, 'Saori, hola');
  assert.deepEqual(c.textos, []);
});

test('!pclub web: solo admins, y nunca en el subbot', async () => {
  const textos = [];
  const ctx = { sock: {}, msg: {}, groupJid: 'web@g.us', senderJid: '9@s.whatsapp.net', args: ['web'], reply: async m => { textos.push(m.text); } };
  await plugin.run({ ...ctx, isAdmin: false });
  await plugin.run({ ...ctx, isAdmin: true, subbot: true });
  assert.match(textos[0], /admins/);
  assert.match(textos[1], /bot principal/);
  montar('web@g.us');
  await plugin.run({ ...ctx, isAdmin: true, args: ['web', 'off'] });
  assert.equal(Escenario.vivo('web@g.us'), null);
});

test('la página monta, presenta y termina el escenario, solo donde se puede', async t => {
  let servidor;
  t.mock.method(Dominio, 'activo', () => true);
  t.mock.method(Dominio, 'direccion', () => servidor.url);
  t.mock.method(Dominio, 'servir', (sub, fn) => { assert.equal(sub, 'pclub'); servidor.fn = fn; return { url: servidor.url, cerrar() {} }; });
  servidor = http.createServer((q, r) => servidor.fn(q, r));
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  servidor.url = `http://127.0.0.1:${servidor.address().port}/`;
  t.after(() => { Sitio.cerrar(); servidor.closeAllConnections(); servidor.close(); });
  const grupo = (id, subject, admin) => ({ id, subject, participants: [{ id: YO, admin }, { id: ASH, phoneNumber: '5215500001234@s.whatsapp.net' }] });
  const grupos = { a: grupo('a@g.us', 'Con club', 'admin'), b: grupo('b@g.us', 'Apagado', 'admin'), c: grupo('c@g.us', 'Ajeno', null) };
  const enviados = [];
  const sock = { user: { id: '99@s.whatsapp.net' }, groupFetchAllParticipating: async () => { throw new Error('rate-overlimit'); }, groupMetadata: async id => Object.values(grupos).find(g => g.id === id) || Promise.reject(new Error('rate-overlimit')), sendMessage: async (j, m) => { enviados.push([j, m]); return { key: { id: 'z' } }; } };
  Sitio.preparar(() => sock);
  Nombres.registrar([ASH], 'Ashley 🌸');
  PClub.cambiarActivo('a@g.us', true);
  PClub.cambiarActivo('c@g.us', true);
  t.mock.method(globalThis, 'fetch', ((real) => async (u, o) => (String(u).includes('deepseek') ? new Response(JSON.stringify({ choices: [{ message: { content: 'Saori: ¡Bienvenidos!' } }] })) : real(u, o)))(fetch));
  process.env.DEEPSEEK_API_KEY ||= 'x';

  const url = await Sitio.enlace([YO], 'Yo', 'a@g.us', YO, null);
  let galleta = '';
  const pedir = async (ruta, cuerpo) => {
    const r = await fetch(servidor.url + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { cookie: galleta, 'x-panel': '1' }, body: cuerpo && JSON.stringify(cuerpo) });
    if (r.headers.get('set-cookie')) galleta = r.headers.get('set-cookie').split(';')[0];
    return { codigo: r.status, ...await r.json() };
  };
  assert.equal((await pedir('api/inicio')).codigo, 401);
  await pedir('api/entrar', { clave: url.split('clave=')[1] });
  const inicio = await pedir('api/inicio');
  assert.deepEqual(inicio.grupos.map(g => g.id), ['a@g.us']);
  assert.ok(inicio.personajes.some(p => p.n === 'Hatsune Miku' && p.voz));
  assert.equal((await pedir('api/grupo?g=a@g.us')).miembros[0].n, 'Ashley 🌸');
  const cuerpo = { ...datos, personas: [{ nombre: 'Ashley', papel: 'se casa', id: ASH, ids: ['robado@lid'] }], abrir: true };
  assert.equal((await pedir('api/poner', { ...cuerpo, grupo: 'c@g.us' })).codigo, 403);
  assert.equal((await pedir('api/poner', { ...cuerpo, grupo: 'b@g.us' })).codigo, 400);
  assert.equal(Escenario.vivo('c@g.us'), null);
  const r = await pedir('api/poner', { ...cuerpo, grupo: 'a@g.us' });
  assert.match(r.r, /Empezó/);
  assert.equal(r.escenario.personas[0].id, ASH);
  assert.deepEqual(Escenario.vivo('a@g.us').personas[0].ids, [ASH, '5215500001234@s.whatsapp.net']);
  for (let i = 0; i < 100 && !enviados.length; i++) await new Promise(s => setTimeout(s, 10));
  assert.deepEqual(enviados, [['a@g.us', { text: '*Saori:* ¡Bienvenidos!' }]]);
  assert.match((await pedir('api/poner', { ...cuerpo, grupo: 'a@g.us' })).r, /Siguen donde iban/);
  assert.equal((await pedir('api/terminar', { grupo: 'a@g.us' })).hasta, 0);
  assert.equal(Escenario.vivo('a@g.us'), null);
});
