require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ff = require('../lib/ffmpeg');
const U = require('../lib/utils');
const Jam = require('../lib/jammable');
const { DATA_DIR } = require('../lib/datos');
const comando = require('../plugins/jam');

U.activarDuenaPrincipal('100@s.whatsapp.net');
Jam.opciones.pausaMs = 1;
delete process.env.JAMMABLE_API_KEY;
const CLAVE = 'jmb_live_AbCdEf1234567890';
const DUENA = '100@s.whatsapp.net', GRUPO = '1@g.us';
const TONO = ff.FFMPEG && execFileSync(ff.FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', '-c:a', 'libmp3lame', '-f', 'mp3', 'pipe:1']);
const VOCES = [{ id: 'm1', name: 'Miku Gritona', url_param: 'miku-gritona' }, { id: 'm2', name: 'Mikú', url_param: 'miku-Ab1' }];

let pedidos, estados, hay = true;
const real = global.fetch;
test.beforeEach(() => {
  pedidos = []; estados = ['pending', 'processing', 'completed'];
  comando.descargar = async () => TONO;
  global.fetch = async (url, o = {}) => {
    const u = new URL(url), cuerpo = typeof o.body === 'string' ? JSON.parse(o.body) : o.body;
    pedidos.push({ m: o.method || 'GET', url: String(url), cuerpo, auth: o.headers?.authorization });
    const si = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
    if (u.host !== 'www.jammable.com') return new Response(o.method === 'PUT' ? '' : TONO);
    if (o.headers.authorization !== `Bearer ${CLAVE}`) return si({ error: { message: 'no' } }, 401);
    const ruta = u.pathname.replace('/api/v1', '');
    if (ruta === '/credits') return si({ data: { balance: 9.5 } });
    if (ruta === '/models') return si({ data: /miku/i.test(u.searchParams.get('search')) ? VOCES : [] });
    if (ruta === '/models/otra-voz') return si({ data: { id: 'o1', name: 'Otra', url_param: 'otra-voz' } });
    if (ruta === '/models/sayori-p-club-latino-XCmJN' && hay) return si({ data: { id: 's1', name: 'Sayori' } });
    if (ruta === '/models/custom-squidward-v21') return si({ data: { id: 'q1', name: 'Squidward' } });
    if (ruta === '/models/custom-spongebob-1000') return si({ data: { id: 'b1', name: 'SpongeBob' } });
    if (ruta === '/models/goku') return si({ data: { id: 'g1', name: 'Goku' } });
    if (ruta === '/models/gru-latino-HXQkx') return si({ data: { id: 'r1', name: 'Gru' } });
    if (ruta === '/models/luis-miguela-p-club-tum2u') return si({ data: { id: 'l1', name: 'Luis Miguela' } });
    if (ruta === '/models/monica-p-club-jIVQH') return si({ data: { id: 'o2', name: 'Monica' } });
    if (ruta === '/models/vanny-p-club-nQDTP') return si({ data: { id: 'v1', name: 'Vanny' } });
    if (/^\/models\/[\w-]+-p-club-\w{5}$/.test(ruta)) return si({ data: { id: ruta.slice(8), name: 'P-Club' } });
    if (ruta === '/uploads') return si({ data: { upload_url: 'https://subida.example/x', headers: { 'Content-Type': 'audio/mpeg' }, audio_url: 'https://audio.example/f.mp3' } }, 201);
    if (ruta === '/covers') return si({ data: { id: 'c1', status: 'pending' } }, 201);
    if (ruta === '/covers/c1') return si({ data: { status: estados.shift() || 'completed', output_urls: { audio: 'https://audio.example/r.mp3' } } });
    return si({ error: { message: 'no existe' } }, 404);
  };
});
test.after(() => { global.fetch = real; });

async function escribir(texto, { chat = GRUPO, de = DUENA, audio } = {}) {
  const textos = [], enviados = [];
  const msg = { message: { extendedTextMessage: { text: texto, contextInfo: audio && { quotedMessage: { audioMessage: audio } } } } };
  await comando.run({ sock: { sendMessage: async (j, c) => enviados.push([j, c]) }, msg, groupJid: chat, senderJid: de, senderPn: de, args: texto.split(' ').filter(Boolean), reply: async c => textos.push(c.text) });
  return { textos, enviados };
}

test('la clave: solo por privado, solo la dueña principal, comprobada y sin repetirla', async () => {
  assert.match((await escribir('miku', { audio: { ptt: true } })).textos[0], /Falta la clave/);
  assert.match((await escribir(`clave ${CLAVE}`)).textos[0], /Borra ese mensaje/);
  assert.match((await escribir(`clave ${CLAVE}`, { de: '555@s.whatsapp.net', chat: '555@s.whatsapp.net' })).textos[0], /solo lo usan/);
  assert.equal(pedidos.length, 0);
  assert.match((await escribir('clave jmb_live_equivocada123', { chat: DUENA })).textos[0], /no es válida/);
  assert.equal(Jam.clave(), '');
  const r = await escribir(`clave ${CLAVE}`, { chat: DUENA });
  assert.match(r.textos[0], /guardada\. Saldo: \$9\.50/);
  assert.ok(!r.textos[0].includes(CLAVE));
  assert.equal(Jam.clave(), CLAVE);
  assert.equal(fs.statSync(path.join(DATA_DIR, 'jammable.json')).mode & 0o777, 0o600);
});

test('convierte: la voz con ese nombre exacto, y la nota de voz vuelve como nota de voz', { skip: !ff.FFMPEG }, async () => {
  const r = await escribir('miku +5', { audio: { ptt: true, seconds: 999 } });
  assert.match(r.textos[0], /\*Mikú\*[\s\S]*primeros 4 minutos/);
  assert.deepEqual(pedidos.find(p => p.url.endsWith('/covers')).cuerpo, { voice_model_id: 'm2', audio_url: 'https://audio.example/f.mp3', pitch_semitones: 5 });
  const [[chat, c]] = r.enviados;
  assert.deepEqual([chat, c.ptt, c.audio.subarray(0, 4).toString()], [GRUPO, true, 'OggS']);
  assert.ok(pedidos.filter(p => !p.url.includes('www.jammable.com')).every(p => !p.auth), 'la clave solo va a Jammable');
  assert.deepEqual(fs.readdirSync(U.TMP_DIR).filter(f => f.startsWith('jam-')), []);

  const cancion = await escribir('otra-voz', { audio: { seconds: 3 } });
  assert.equal(cancion.enviados[0][1].mimetype, 'audio/mpeg');
  assert.deepEqual(pedidos.filter(p => p.url.endsWith('/covers')).at(-1).cuerpo.voice_model_id, 'o1');
});

test('mujer u hombre: quién canta la original, y el tono se ajusta una octava', { skip: !ff.FFMPEG }, async () => {
  const tono = async t => { const r = await escribir(t, { audio: { seconds: 3 } }); return [pedidos.filter(p => p.url.endsWith('/covers')).at(-1).cuerpo.pitch_semitones, r.textos[0]]; };
  const [baja, aviso] = await tono('goku mujer'); assert.equal(baja, -12); assert.match(aviso, /Canta una mujer, así que bajo/);
  assert.equal((await tono('bob esponja MUJER'))[0], -12); assert.equal((await tono('saori hombre'))[0], 12); assert.equal((await tono('luis miguela hombre +2'))[0], 14);
  for (const t of ['goku hombre', 'saori mujer', 'saori']) assert.equal((await tono(t))[0], undefined, t);
  assert.equal((await tono('saori mujer -3'))[0], -3);
  const antes = pedidos.filter(p => p.url.endsWith('/covers')).length;
  assert.match((await escribir('miku mujer', { audio: { seconds: 3 } })).textos[0], /No sé si la voz de \*Mikú\*/);
  assert.equal(pedidos.filter(p => p.url.endsWith('/covers')).length, antes, 'no gasta');
});

test('avisa sin gastar cuando falta algo, y cuenta el fallo de Jammable', { skip: !ff.FFMPEG }, async () => {
  const gastos = () => pedidos.filter(p => p.url.endsWith('/covers')).length;
  assert.match((await escribir('miku')).textos[0], /Responde a un audio/);
  assert.match((await escribir('miku', { de: '555@s.whatsapp.net', audio: {} })).textos[0], /solo lo usan/);
  assert.match((await escribir('nadie', { audio: {} })).textos[0], /No encontré ninguna voz/);
  assert.match((await escribir('miku +30', { audio: {} })).textos[0], /-24 a \+24/);
  comando.descargar = async () => Buffer.from('no es audio');
  assert.match((await escribir('miku', { audio: {} })).textos.at(-1), /no pude leer el audio/);
  comando.descargar = async () => Buffer.alloc(0);
  assert.match((await escribir('miku', { audio: {} })).textos.at(-1), /no me dejó descargar/);
  const mudo = path.join(U.TMP_DIR, 'mudo.mp4');
  execFileSync(ff.FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=s=64x64:d=1', mudo]);
  const datos = fs.readFileSync(mudo);
  comando.descargar = async () => datos;
  assert.match((await escribir('miku', { audio: {} })).textos.at(-1), /no tiene sonido/);
  assert.equal(gastos(), 0);
  assert.match((await escribir('voces miku')).textos[0], /Miku Gritona\n\s+\*!jam miku-gritona\*/);
  comando.descargar = async () => TONO;
  for (let i = 0; i < 4; i++) { // si un fallo dejara el turno ocupado, el cuarto diría que hay cola
    estados = ['failed'];
    assert.match((await escribir('miku', { audio: {} })).textos.at(-1), /no pudo convertir/);
  }
});

test('!jam list enseña cada voz fija una vez, separadas por grupo', async () => {
  const [texto] = (await escribir('list')).textos;
  const [club, otros] = texto.split('Otros personajes');
  assert.equal((texto.match(/^• /gm) || []).length, Jam.fijas().length);
  for (const n of ['saori', 'luis miguela', 'pena', 'adefesia']) assert.ok(club.includes(`*!jam ${n}*`), n);
  for (const n of ['calamardo', 'goku', 'gru', 'ladybug']) assert.ok(otros.includes(`*!jam ${n}*`), n);
  assert.equal((await escribir('voces')).textos[0], texto);
});

test('las voces fijas siempre son las mismas, y si desaparece no se cambia por otra', async () => {
  assert.equal((await Jam.elegirVoz('SAORI')).id, 's1');
  for (const n of ['Calamardo', 'squidward']) assert.equal((await Jam.elegirVoz(n)).id, 'q1');
  for (const n of ['Bob Esponja', 'bob', 'spongebob']) assert.equal((await Jam.elegirVoz(n)).id, 'b1');
  assert.equal((await Jam.elegirVoz('Goku')).id, 'g1');
  assert.equal((await Jam.elegirVoz('Gru')).id, 'r1');
  for (const n of ['Luis Miguela', 'luismiguela']) assert.equal((await Jam.elegirVoz(n)).id, 'l1');
  assert.equal((await Jam.elegirVoz('Mónica')).id, 'o2');
  assert.equal((await Jam.elegirVoz('Vanny')).id, 'v1');
  for (const [n, id] of [['Vladimita', 'vladimita'], ['natasha', 'natasha'], ['yasuri', 'yasuri'], ['misi', 'misi'], ['Pe-Na', 'pe-na'], ['pena', 'pe-na'], ['Papitas', 'papitas'], ['adefecia', 'adefesia']]) assert.match((await Jam.elegirVoz(n)).id, new RegExp(`^${id}-p-club-`));
  hay = false;
  await assert.rejects(Jam.elegirVoz('Saori'), /ya no está/);
});

test('perdona errores de dedo en nombres largos, y explica si el buscador falla', async () => {
  for (const n of ['Luis muguela', 'luis migela']) assert.equal((await Jam.elegirVoz(n)).id, 'l1');
  assert.equal((await Jam.elegirVoz('calamrdo')).id, 'q1');
  for (const n of ['luis miguel', 'sayori', 'monika']) assert.equal(await Jam.elegirVoz(n), null, n);
  const antes = global.fetch;
  global.fetch = async (u, o) => (String(u).includes('search=') ? new Response('{"error":{"message":"Internal server error"}}', { status: 500 }) : antes(u, o));
  await assert.rejects(Jam.elegirVoz('miku'), /buscador.*fallando.*saori, calamardo, bob esponja, goku, gru, fernanfloo, mrbeast, ladybug, teto, luis miguela, monica, vanny, vladimita, natasha, yasuri, misi, pena, papitas, adefesia, cappie$/);
});

test('!jam2: un tono fuera de rango no deja el turno ocupado', async () => {
  const Cliente = require('../lib/jamweb/cliente');
  const antes = Cliente.haySesion;
  Cliente.haySesion = () => true;
  try {
    const jam2 = require('../plugins/jam2'), textos = [];
    const msg = { message: { extendedTextMessage: { contextInfo: { quotedMessage: { audioMessage: {} } } } } };
    for (let i = 0; i < 4; i++) await jam2.run({ sock: { sendMessage: async (j, c) => textos.push(c.text) }, msg, groupJid: GRUPO, senderJid: DUENA, senderPn: DUENA, args: ['ladybug', '+50'], reply: async c => textos.push(c.text) });
    assert.equal(textos.length, 4);
    for (const t of textos) assert.match(t, /de -24 a \+24/);
  } finally { Cliente.haySesion = antes; }
});

test('!jam2: separa las voces de un dueto, su tono y quién canta la original', () => {
  const { leerPedido } = require('../plugins/jam2');
  const leer = t => leerPedido(t.split(' '));
  assert.deepEqual(leer('luis miguela +5'), { voces: [{ nombre: 'luis miguela', tono: 5 }], canta: null });
  assert.deepEqual(leer('saori hombre +2'), { voces: [{ nombre: 'saori', tono: 2 }], canta: 'hombre' });
  assert.deepEqual(leer('saori +12 + goku -12'), { voces: [{ nombre: 'saori', tono: 12 }, { nombre: 'goku', tono: -12 }], canta: null });
  assert.deepEqual(leer('saori, bob esponja y goku hombre'), { voces: [{ nombre: 'saori', tono: 0 }, { nombre: 'bob esponja', tono: 0 }, { nombre: 'goku', tono: 0 }], canta: 'hombre' });
  assert.deepEqual(leer('saori +goku').voces.map(v => v.nombre), ['saori', 'goku']);
});

test('!jam2: el dueto manda todas las voces, cada una con su octava; ni repetidas ni más de 6', async () => {
  const Cliente = require('../lib/jamweb/cliente'), jam2 = require('../plugins/jam2');
  const antes = { ...Cliente }, bajar = jam2.descargar, textos = [], hechos = [];
  const ids = { saori: 'saori-x', goku: 'goku', ladybug: Jam.FIJAS.get('ladybug') };
  let plan = 'active';
  Object.assign(Cliente, {
    haySesion: () => true, estadoSesion: async () => ({ subscriptions: [{ status: plan }] }),
    resolverVoz: async n => ids[n] && { id: `id-${n}`, nombre: n, codigo: ids[n] },
    convertir: async (mp3, voces, o) => { hechos.push({ voces, o }); return TONO; },
  });
  jam2.descargar = async () => TONO;
  const msg = { message: { extendedTextMessage: { contextInfo: { quotedMessage: { audioMessage: {} } } } } };
  const pedir = async t => { textos.length = 0; await jam2.run({ sock: { sendMessage: async (j, c) => textos.push(c.text || 'AUDIO') }, msg, groupJid: GRUPO, senderJid: DUENA, senderPn: DUENA, args: t.split(' '), reply: async c => textos.push(c.text) }); return textos.join('\n'); };
  try {
    assert.equal(await pedir('ladybug + goku hombre'), 'AUDIO'); // sin avisos: basta la reacción ⏳
    assert.match(hechos[0].o.nombre, /^Dueto ladybug \+ goku/);
    assert.deepEqual(hechos[0].voces.map(v => [v.id, v.tono]), [['id-ladybug', 12], ['id-goku', 0]]);
    assert.match(await pedir('goku + goku'), /repetida/);
    assert.match(await pedir('goku + nadie'), /No encontré la voz "nadie"/);
    assert.match(await pedir('a + b + c + d + e + f + g'), /Como mucho 6/);
    plan = 'canceled';
    assert.match(await pedir('goku + ladybug'), /duetos solo salen por la web/);
    assert.equal(hechos.length, 1);
  } finally { Object.assign(Cliente, antes); jam2.descargar = bajar; }
});

test('!jam2: de un video vuelve el video, con la imagen intacta y el sonido nuevo en su sitio', async () => {
  const Cliente = require('../lib/jamweb/cliente'), jam2 = require('../plugins/jam2');
  const antes = { ...Cliente }, bajar = jam2.descargar, enviados = [], subidos = [];
  const dir = fs.mkdtempSync(path.join(DATA_DIR, 'jamvideo-')), f = n => path.join(dir, n);
  const correr = (...a) => execFileSync(ff.FFMPEG, ['-v', 'error', '-y', ...a]);
  // El sonido del video empieza un segundo tarde
  correr('-f', 'lavfi', '-i', 'testsrc=d=3:s=64x48:r=10', '-itsoffset', '1', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f('v.mp4'));
  correr('-f', 'lavfi', '-i', 'testsrc=d=1:s=65x49:r=10', '-f', 'lavfi', '-i', 'sine=d=1', '-c:v', 'libvpx', '-c:a', 'libopus', f('d.webm'));
  const huella = v => { fs.writeFileSync(f('h'), v); return correr('-i', f('h'), '-map', '0:v', '-c', 'copy', '-f', 'md5', '-').toString(); };
  const info = v => { fs.writeFileSync(f('i'), v); return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', '-show_format', f('i')])); };
  Object.assign(Cliente, {
    haySesion: () => true, estadoSesion: async () => ({ subscriptions: [{ status: 'active' }] }),
    resolverVoz: async n => ({ id: n, nombre: n, codigo: n }), convertir: async mp3 => { subidos.push(mp3); return TONO; },
  });
  const pedir = async (quotedMessage, archivo, texto = 'saori') => {
    enviados.length = 0;
    jam2.descargar = async () => fs.readFileSync(f(archivo));
    const s = async (j, c) => { enviados.push(c); };
    await jam2.run({ sock: { sendMessage: s }, msg: { message: { extendedTextMessage: { contextInfo: { quotedMessage } } } }, groupJid: GRUPO, senderJid: DUENA, senderPn: DUENA, args: texto.split(' '), reply: c => s(0, c) });
    assert.equal(enviados.length, 1, JSON.stringify(enviados.map(e => e.text)));
    return enviados[0];
  };
  try {
    const { video } = await pedir({ videoMessage: { mimetype: 'video/mp4' } }, 'v.mp4');
    assert.equal(huella(video), huella(fs.readFileSync(f('v.mp4'))));
    const { streams, format } = info(video);
    assert.deepEqual(streams.map(x => x.codec_name), ['h264', 'aac']);
    assert.ok(Math.abs(format.duration - 3) < 0.2, `dura ${format.duration}`);
    assert.ok(Math.abs(info(subidos[0]).format.duration - 3) < 0.2, 'el silencio del principio se conserva');
    assert.equal((await pedir({ ptvMessage: { mimetype: 'video/mp4' } }, 'v.mp4')).ptv, true);
    assert.ok((await pedir({ videoMessage: {} }, 'v.mp4', 'saori audio')).audio);
    assert.ok((await pedir({ videoMessage: { viewOnce: true } }, 'v.mp4')).audio);
    assert.equal(info((await pedir({ documentMessage: { mimetype: 'video/webm' } }, 'd.webm')).video).streams[0].codec_name, 'h264');
    assert.match((await pedir({ videoMessage: { seconds: 900 } }, 'v.mp4')).caption, /4 minutos/);
  } finally { Object.assign(Cliente, antes); jam2.descargar = bajar; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('en el subbot: !jam convierte, también desde su propio número, y la clave y la sesión solo van con el principal', { skip: !ff.FFMPEG }, async () => {
  const correr = async (plugin, texto, { de = DUENA, fromMe = false } = {}) => {
    const salida = [];
    const msg = { key: { fromMe }, message: { extendedTextMessage: { contextInfo: { quotedMessage: { audioMessage: { seconds: 3 } } } } } };
    await plugin.run({ sock: { sendMessage: async (j, c) => salida.push(c.audio ? 'AUDIO' : c.text) }, msg, groupJid: GRUPO, senderJid: de, senderPn: de, args: texto.split(' '), subbot: true, reply: async c => salida.push(c.text) });
    return salida;
  };
  Jam.guardarClave(CLAVE);
  assert.equal((await correr(comando, 'goku')).at(-1), 'AUDIO');
  assert.equal((await correr(comando, 'goku', { de: '77@s.whatsapp.net', fromMe: true })).at(-1), 'AUDIO');
  assert.match((await correr(comando, 'goku', { de: '77@s.whatsapp.net' }))[0], /solo lo usan/);
  assert.match((await correr(comando, `clave ${CLAVE}`))[0], /con el bot principal/);
  const jam2 = require('../plugins/jam2');
  for (const o of ['login', 'logout', 'estado']) assert.deepEqual(await correr(jam2, o), ['🔒 La sesión de Jammable se gestiona con el bot principal.']);
});
