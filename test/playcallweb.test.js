require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const WebSocket = require('ws');
const U = require('../lib/utils');
const Dominio = require('../lib/dominio');
const V = require('../lib/videoweb');
const Fish = require('../lib/fishaudio');
const VozFish = require('../lib/voz-fish');
const Pinterest = require('../lib/pinterest');
const HttpPublico = require('../lib/http-publico');
const Llamadas = require('../lib/llamadas');
const P = require('../lib/playcall');
// El disfraz descarga la foto original con abrirHttp: aquí se le da una de mentira
const original = Buffer.from('foto de siempre');
HttpPublico.abrirHttp = async () => ({ res: Object.assign(require('node:stream').Readable.from([original]), { statusCode: 200 }) });
const Disfraz = require('../lib/disfraz');
const Sitio = require('../lib/playcall-sitio');

const YO = '1@s.whatsapp.net', ANA = '22@lid';
const hasta = async (fn, que) => { for (let i = 0; i < 200; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail(`no pasó: ${que}`); };

test('!playcallweb: elegir, preparar, llamar disfrazado, oír, hablar y dejar todo como estaba', async t => {
  let owner = true, servidor;
  const pasos = [];
  t.mock.method(U, 'isBotOwner', (...j) => owner && j.includes(YO));
  t.mock.method(Dominio, 'activo', () => true);
  t.mock.method(Dominio, 'direccion', () => servidor.url);
  t.mock.method(Dominio, 'servir', (sub, fn, vivo) => { servidor.fn = fn; servidor.on('upgrade', vivo); return { url: servidor.url, cerrar() {} }; });
  servidor = http.createServer((q, r) => servidor.fn(q, r));
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  servidor.url = `http://127.0.0.1:${servidor.address().port}/`;
  t.after(() => { Sitio.cerrar(); servidor.closeAllConnections(); servidor.close(); });

  t.mock.method(Fish, 'hayClave', () => true);
  t.mock.method(VozFish, 'vozFish', async () => Buffer.from('ogg'));
  VozFish.COMANDOS.set('mita', { name: 'mita', nombre: 'Mita', voz: 'x' });
  t.mock.method(V, 'buscarYouTube', async () => [{ id: 'aaaaaaaaaaa', titulo: 'Corta', autor: 'A', dur: 100 }, { id: 'bbbbbbbbbbb', titulo: 'Larga', autor: 'A', dur: 1000 }]);
  t.mock.method(P, 'descargar', async (e, x, dir) => { const audio = path.join(dir, 'api.mp3'); fs.writeFileSync(audio, 'mp3'); return { audio }; });
  t.mock.method(Pinterest, 'buscar', async () => [{ fotos: ['x'] }]);
  t.mock.method(Pinterest, 'cuadrada', async () => Buffer.from('monika'));

  let datos, acabar;
  t.mock.method(Llamadas, 'marcar', async d => {
    pasos.push(`marca ${d.jid}`);
    datos = d;
    const c = { musica: r => pasos.push(`suena ${path.basename(r)}`), voz: r => pasos.push(`dice ${path.basename(r)}`), fin: new Promise(r => { acabar = m => r({ motivo: m, segundos: 5 }); }) };
    d.señal.addEventListener('abort', () => acabar('cancelada'));
    d.contestar = () => d.alContestar(c);
    return c;
  });
  const grupo = (id, subject, ...ids) => ({ id, subject, participants: ids.map(i => (typeof i === 'string' ? { id: i } : i)) });
  const sock = {
    user: { id: '99:3@s.whatsapp.net', name: 'Bot' }, ev: new EventEmitter(),
    groupFetchAllParticipating: async () => ({ a: grupo('a@g.us', 'Amigas', YO, { id: ANA, phoneNumber: '5215500001234@s.whatsapp.net' }, '99@s.whatsapp.net'), b: grupo('b@g.us', 'Ajeno', '7@lid') }),
    profilePictureUrl: async () => 'https://pps.whatsapp.net/x',
    query: async n => { pasos.push(`foto ${n.content[0].content}`); },
    updateProfileName: async n => { pasos.push(`nombre ${n}`); },
  };
  // El subbot es otra cuenta, con otro perfil y otros grupos
  const pasosSub = [];
  const sub = { ...sock, user: { id: '77@s.whatsapp.net', name: 'Subbot' }, groupFetchAllParticipating: async () => ({ s: grupo('s@g.us', 'Del subbot', YO, '33@lid') }), updateProfileName: async n => { pasosSub.push(n); } };
  let principal = false;
  t.mock.method(U, 'esPrincipalVerdadera', (...j) => principal && j.includes(YO));
  Sitio.preparar(() => sock, () => sub);

  const clave = (await Sitio.enlace([YO], 'Bea')).split('clave=')[1];
  let cookie = '';
  const pedir = async (ruta, cuerpo) => {
    const r = await fetch(servidor.url + ruta, { headers: { cookie, ...(cuerpo && { 'x-panel': '1' }) }, ...(cuerpo && { method: 'POST', body: JSON.stringify(cuerpo) }) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
    const texto = await r.text();
    try { return { codigo: r.status, ...JSON.parse(texto) }; } catch { return { codigo: r.status, texto }; }
  };
  assert.equal((await pedir('api/inicio')).codigo, 401, 'sin enlace no se ve nada');
  await pedir('api/entrar', { clave });
  const inicio = await pedir('api/inicio');
  assert.deepEqual(inicio.grupos.map(g => g.n), ['Amigas'], 'no enseña grupos ajenos');
  assert.deepEqual((await pedir('api/gente?grupo=&q=1234')).gente.map(p => [p.id, p.g]), [[ANA, 'a@g.us']], 'busca en todos los grupos y sin el bot');
  assert.equal((await pedir('api/gente?grupo=b@g.us&q=')).total, 0);

  assert.deepEqual((await pedir('api/buscar', { texto: 'x' })).videos.map(v => v.titulo), ['Corta']);
  await pedir('api/poner', { id: 'aaaaaaaaaaa', titulo: 'Corta' });
  const [foto] = (await pedir('api/fotos', { texto: 'monika ddlc' })).fotos;
  assert.equal((await pedir(`api/foto?k=${foto}`)).texto, 'monika');

  const llamada = { grupo: 'a@g.us', persona: ANA, nombre: 'Monika', foto };
  assert.match((await pedir('api/llamar', llamada)).error, /conexión en vivo/, 'sin la página conectada no se llama');
  const ws = new WebSocket(`${servidor.url.replace('http', 'ws')}vivo`, { headers: { cookie }, origin: servidor.url.slice(0, -1) });
  let estado; const oido = [];
  ws.on('message', (m, bin) => { if (bin) oido.push(String(m)); else estado = JSON.parse(m); });
  await hasta(() => estado?.cola[0]?.estado === 'lista', 'lista');
  assert.match((await pedir('api/llamar', { ...llamada, persona: '7@lid' })).error, /ya no está/);
  assert.equal((await pedir('api/llamar', llamada)).ok, true);
  await hasta(() => datos, 'marcar');
  assert.deepEqual(pasos, ['foto monika', 'nombre Monika', `marca ${ANA}`], 'el disfraz va antes de que suene');
  assert.match((await pedir('api/llamar', llamada)).error, /otra llamada/);

  datos.contestar();
  datos.alOir(Buffer.from('hola'));
  await hasta(() => oido.length && estado.sonando === 'Corta', 'suena y se oye');
  assert.equal((await pedir('api/voz', { voz: 'mita', texto: 'Hola', emocion: 'feliz' })).ya, true);
  assert.deepEqual(pasos.splice(3), ['suena api.mp3', 'dice voz.ogg']);
  datos.alAcabar('voz'); datos.alAcabar('musica');
  await hasta(() => !estado.sonando && !estado.hablando, 'acaba');

  await pedir('api/colgar', {});
  await hasta(() => pasos.length === 5, 'vuelve el perfil');
  assert.deepEqual(pasos.slice(3), ['nombre Bot', `foto ${original}`]);
  assert.deepEqual(Disfraz.pendiente(sock), {});
  assert.equal(P.enCurso(), null);
  assert.match((await pedir('api/llamar', llamada)).error, /hace poco/);

  const conSub = { con: 'subbot', grupo: 's@g.us', persona: '33@lid', nombre: 'Yuri' };
  assert.equal(inicio.subbot, null, 'owners y VIP no ven la opción');
  for (const r of [await pedir('api/llamar', conSub), await pedir('api/grupos?con=subbot'), await pedir('api/gente?con=subbot&q=')]) assert.match(r.error, /dueña principal/);
  principal = true;
  assert.deepEqual((await pedir('api/inicio')).subbot, { conectado: true });
  assert.deepEqual((await pedir('api/grupos?con=subbot')).grupos.map(g => g.n), ['Del subbot']);
  datos = null;
  const antes = pasos.length;
  assert.equal((await pedir('api/llamar', conSub)).ok, true);
  await hasta(() => datos, 'marcar con el subbot');
  assert.equal(datos.sock, sub);
  await pedir('api/colgar', {});
  await hasta(() => pasosSub.length === 2, 'vuelve el perfil del subbot');
  assert.deepEqual(pasosSub, ['Yuri', 'Subbot']);
  assert.deepEqual(pasos.slice(antes), [`marca 33@lid`], 'el perfil del bot principal no se toca');

  owner = false;
  assert.equal((await pedir('api/inicio')).codigo, 401, 'sin permiso se cierra');
  ws.terminate();
});

test('escenas y guiones: se escriben, se graban, se oyen, se recortan y suenan cuando se elige', async t => {
  const { execFileSync } = require('node:child_process');
  const { FFMPEG } = require('../lib/ffmpeg');
  if (!FFMPEG) return t.skip('sin ffmpeg');
  const PClub = require('../lib/pclub');
  require('../plugins/monika');
  let servidor;
  t.mock.method(U, 'isBotOwner', () => true);
  t.mock.method(Dominio, 'activo', () => true);
  t.mock.method(Dominio, 'direccion', () => servidor.url);
  t.mock.method(Dominio, 'servir', (sub, fn, vivo) => { servidor.fn = fn; servidor.on('upgrade', vivo); return { url: servidor.url, cerrar() {} }; });
  servidor = http.createServer((q, r) => servidor.fn(q, r));
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  servidor.url = `http://127.0.0.1:${servidor.address().port}/`;
  t.after(() => { Sitio.cerrar(); servidor.closeAllConnections(); servidor.close(); });
  t.mock.method(Fish, 'hayClave', () => true);
  t.mock.method(console, 'error', () => {});
  const ogg = execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=4', '-c:a', 'libopus', '-f', 'ogg', 'pipe:1']);
  let grabadas;
  t.mock.method(PClub, 'grabar', async r => { grabadas = r; return { audio: ogg, faltan: 0 }; });
  t.mock.method(PClub, 'escribirEscena', async idea => `🎬 ${idea}\nSaori (asustada): ¿Qué fue eso?`);
  const sock = { user: { id: '99@s.whatsapp.net', name: 'Bot' }, ev: new EventEmitter(), groupFetchAllParticipating: async () => ({ a: { id: 'a@g.us', subject: 'A', participants: [{ id: YO }, { id: '44@lid' }] } }) };
  Sitio.preparar(() => sock, () => null);
  const clave = (await Sitio.enlace([YO], 'Bea')).split('clave=')[1];
  let cookie = '';
  const pedir = async (ruta, cuerpo) => {
    const r = await fetch(servidor.url + ruta, { headers: { cookie, ...(cuerpo && { 'x-panel': '1' }) }, ...(cuerpo && { method: 'POST', body: JSON.stringify(cuerpo) }) });
    cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
    return r.headers.get('content-type')?.includes('json') ? { codigo: r.status, ...await r.json() } : { codigo: r.status, tipo: r.headers.get('content-type') };
  };
  await pedir('api/entrar', { clave });
  const lista = async () => (await pedir('api/inicio')).cola;
  const lista1 = async () => { let x; await hasta(async () => { [x] = (await lista()).slice(-1); return x?.estado === 'lista'; }, 'lista'); return x; };

  const { guion } = await pedir('api/escena', { idea: 'un ruido' });
  assert.match(guion, /Saori \(asustada\)/);
  assert.match((await pedir('api/guion', { guion: 'Kiosquera (feliz): hola' })).error, /tiene voz: Kiosquera/);
  assert.deepEqual((await pedir('api/guion', { guion: `${guion}\nMonika (enojada, encima): ¡Fui yo!\nKiosquera (feliz): Hola` })).sinVoz, ['Kiosquera']);
  assert.deepEqual(grabadas.map(r => [r.personaje, r.emocion, r.union, r.texto]), [['Saori', 'asustada', undefined, '¿Qué fue eso?'], ['Monika', 'enojada', 'encima', '¡Fui yo!']]);
  let x = await lista1();
  assert.deepEqual([x.t, x.tipo, x.cortada], ['un ruido', 'escena', false]);
  assert.equal((await pedir(`api/pieza?k=${x.k}`)).tipo, 'audio/ogg');

  const dura = async () => (await pedir(`api/onda?k=${x.k}`)).dur;
  const casi = async (n, que) => { const d = await dura(); assert.ok(Math.abs(d - n) < 0.08, `${que}: ${d}`); };
  const corta = async (ini, fin, quitar) => { const r = await pedir('api/cortar', { k: x.k, ini, fin, quitar, version: x.version }); if (r.ok) x = await lista1(); return r; };
  await casi(4, 'entera');
  assert.match((await corta(0, 4)).error, /marcado entero/);
  assert.match((await corta(0, 4, true)).error, /no quedaría nada/);
  assert.match((await corta(2, 2.05)).error, /más largo/);
  await corta(1, 3.5);
  await casi(2.5, 'deja solo lo marcado');
  await corta(0.5, 1.5, true);
  await casi(1.5, 'quita lo marcado');
  await corta(0, 0.5, true);
  await casi(1, 'quita el principio');
  assert.match((await pedir('api/cortar', { k: x.k, ini: 0, fin: 1, version: 0 })).error, /cambió/);
  assert.equal(x.cortada, true);
  await pedir('api/original', { k: x.k });
  x = await lista1();
  await casi(4, 'original');

  // Con «que suene sola» apagado, en la llamada solo suena lo elegido
  const pasos = [];
  let datos, acabar;
  t.mock.method(Llamadas, 'marcar', async d => { datos = d; d.señal.addEventListener('abort', () => acabar({ motivo: 'cancelada', segundos: 1 })); return { fin: new Promise(r => { acabar = r; }) }; });
  const ws = new WebSocket(`${servidor.url.replace('http', 'ws')}vivo`, { headers: { cookie }, origin: servidor.url.slice(0, -1) });
  t.after(() => ws.terminate());
  await new Promise(r => ws.on('open', r));
  assert.match((await pedir('api/ahora', { k: x.k })).error, /nadie/);
  await pedir('api/auto', { si: false });
  assert.equal((await pedir('api/llamar', { grupo: 'a@g.us', persona: '44@lid' })).ok, true);
  await hasta(() => datos, 'marcar');
  datos.alContestar({ musica: r => pasos.push(r), voz() {}, saltar: () => datos.alAcabar('musica') });
  assert.deepEqual(pasos, []);
  await pedir('api/guion', { guion: 'Saori (feliz): otra' });
  const otra = await lista1();
  await pedir('api/ahora', { k: x.k });
  assert.equal(pasos.length, 1);
  assert.deepEqual((await lista()).map(y => y.k), [otra.k]);
  await pedir('api/ahora', { k: otra.k });
  assert.equal(pasos.length, 2);
  assert.equal(fs.existsSync(pasos[0]), false, 'lo que ya sonó no ocupa sitio');
  datos.alAcabar('musica');
  await pedir('api/colgar', {});
  await hasta(() => !P.enCurso(), 'cuelga');
});

test('si el bot se apaga disfrazado, al volver recupera lo de verdad aunque el primer intento falle', async () => {
  const pasos = [];
  let falla = true;
  const sock = {
    user: { id: '99@s.whatsapp.net', name: 'Bot' },
    profilePictureUrl: async () => { throw Object.assign(new Error('sin foto'), { output: { statusCode: 404 } }); },
    query: async () => {}, removeProfilePicture: async () => { pasos.push('sin foto'); },
    updateProfileName: async n => { if (n === 'Bot' && falla) { falla = false; throw new Error('corte'); } pasos.push(n); },
  };
  await Disfraz.poner(sock, { nombre: 'Monika', foto: Buffer.from('m') });
  sock.user.name = 'Monika';
  await Disfraz.poner(sock, { nombre: 'Yuri' }); // no debe tomar «Monika» por el nombre de verdad
  assert.equal(await Disfraz.devolver(() => sock, () => false, [1]), true);
  assert.deepEqual(pasos, ['Monika', 'Yuri', 'sin foto', 'Bot']);
});
