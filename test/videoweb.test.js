require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const leer = require('./leer-mensaje');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const Tunel = require('../lib/tunel');
const U = require('../lib/utils');
const M = require('../panel/video-modelo');
const V = require('../lib/videoweb');
const Sitio = require('../lib/videoweb-sitio');
const { construir } = require('../lib/videoweb-motor');
const comando = require('../plugins/videoeditor');

const hacer = (f, ...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a, f]);
const aqui = n => path.join(U.DATA_DIR, n);
const VIDEO = aqui('v.mp4'), SON = aqui('s.mp3');
hacer(VIDEO, '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p');
hacer(SON, '-f', 'lavfi', '-i', 'sine=220:d=3');
async function poner(m, origen, nombre = 'x') { const f = path.join(m.carpeta, `subida-${V.id()}`); fs.copyFileSync(origen, f); const i = V.agregar(m, f, nombre); await m.medios[i].lista; return i; }

test('lo que llega de la página se rehace campo por campo', () => {
  const medios = { a: { tipo: 'video', dur: 5, ancho: 100, alto: 100, audio: true }, s: { tipo: 'audio', dur: 9, audio: true } };
  const p = M.limpiar({ formato: "9:16'; x", fondo: { tipo: 'color', color: 'red;movie=/etc/passwd' }, clips: [{ id: "a'b", m: 'a', ini: -4, fin: 1e9, vel: 0, x: NaN, z: '3', filtro: '__proto__', voz: 'constructor', mov: 'x', aj: { brillo: 99 }, fx: { pixel: 'a' }, tr: { t: 'toString', d: 1 }, kf: [{ t: 'a' }] }, { m: 'no' }, { m: 's' }, { m: '__proto__' }], capas: [{ tipo: 'texto', m: 'a', txt: 'hola', color: "';", fuente: "A'; b" }, { tipo: 'raro', m: 's' }], audios: [{ m: 's', vol: -3 }] }, medios);
  assert.equal(p.clips.length, 1);
  const [c] = p.clips;
  assert.deepEqual([c.id, c.ini, c.fin, c.vel, c.x, c.z, c.filtro, c.voz, c.mov, c.aj.brillo, c.fx.pixel, c.tr], ['ab', 0, 5, 0.1, 0, 1, '', '', '', 1, 0, null]);
  assert.deepEqual([p.formato, p.fondo.color, p.capas.length, p.capas[0].color, p.capas[0].m, p.audios[0].vol], ['original', '#000000', 1, '#ffffff', null, 0]);
});

test('la expresión para ffmpeg y la de la página dan lo mismo', () => {
  const clip = (x, a, b) => Math.min(b, Math.max(a, x)), lt = (a, b) => a < b, si = (c, a, b) => (c ? a : b);
  for (const mov of ['', ...Object.keys(M.MOVIMIENTOS)]) for (const bucle of ['', ...Object.keys(M.BUCLES)]) for (const ent of ['', ...Object.keys(M.ENTRADAS)]) {
    const e = M.estado({ x: 0.1, y: 0, z: 1, ang: 20, mov, bucle, ent, sal: ent, kf: [{ t: 0, x: 0, y: 0, z: 1, ang: 0 }, { t: 1, x: 0.5, y: -0.2, z: 2, ang: 90 }] }, 3, 1);
    for (const k of ['x', 'y', 'z', 'ang']) {
      const f = new Function('t', 'clip', 'lt', 'si', 'sin', `return ${e[k].s.replace(/\bif\(/g, 'si(')}`);
      for (const t of [1, 1.3, 2.5, 3.9]) assert.ok(Math.abs(f(t, clip, lt, si, Math.sin) - e[k].v(t)) < 1e-2, `${mov} ${bucle} ${ent} ${k} ${t}`);
    }
  }
});

test('un archivo preparado para leer otros archivos o salir a internet no se acepta', async () => {
  const m = V.mesa('malo');
  for (const [n, t] of [['l.m3u8', '#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n#EXT-X-ENDLIST'], ['l.txt', `ffconcat version 1.0\nfile '${VIDEO}'`], ['b.bin', 'nada']]) {
    fs.writeFileSync(aqui(n), t);
    const i = await poner(m, aqui(n));
    assert.equal(m.medios[i].estado, 'error', n);
  }
  V.cerrar('malo');
  assert.equal(fs.existsSync(m.carpeta), false);
});

test('fotos, GIF, videos girados y grabaciones sin duración se preparan bien', async () => {
  const m = V.mesa('tipos');
  fs.writeFileSync(aqui('f.jpg'), await sharp({ create: { width: 40, height: 20, channels: 3, background: '#f00' } }).withExif({ IFD0: { Copyright: 'secreto' } }).jpeg().toBuffer());
  hacer(aqui('g.gif'), '-f', 'lavfi', '-i', 'testsrc2=s=61x41:r=5:d=1');
  hacer(aqui('r.mp4'), '-display_rotation', '90', '-i', VIDEO, '-c', 'copy');
  fs.writeFileSync(aqui('w.webm'), execFileSync('ffmpeg', ['-v', 'error', '-i', SON, '-c:a', 'libopus', '-f', 'webm', '-']));
  const [f, g, r, w] = await Promise.all(['f.jpg', 'g.gif', 'r.mp4', 'w.webm'].map(x => poner(m, aqui(x))));
  const x = m.medios;
  assert.deepEqual([x[f].tipo, x[f].ancho, x[f].alto, (await sharp(x[f].ruta).metadata()).exif], ['imagen', 40, 20, undefined]);
  assert.deepEqual([x[g].tipo, x[g].ancho], ['video', 60]);
  assert.deepEqual([x[r].ancho, x[r].alto], [180, 320]);
  assert.equal(x[w].tipo, 'audio');
  assert.ok(Math.abs(x[w].dur - 3) < 0.1);
  V.cerrar('tipos');
});

test('el video final dura lo que dice la línea de tiempo y lleva lo que se puso', async () => {
  const m = V.mesa('final'), [a, s] = await Promise.all([poner(m, VIDEO), poner(m, SON)]);
  assert.equal(m.medios[a].tira > 0 && !!m.medios[a].onda, true);
  const p = { formato: '1:1', nivelar: true, clips: [{ m: a, ini: 0.2, fin: 1.8, vel: 2, ang: 10, voz: 'robot', filtro: 'sepia', fx: { grano: 0.5, vineta: 0.5 } }, { m: a, ini: 0, fin: 1.5, tr: { t: 'radial', d: 0.4 }, kf: [{ t: 0, x: 0, y: 0, z: 0.5, ang: 0 }, { t: 1, x: 0.2, y: 0, z: 1, ang: 90 }] }], capas: [{ tipo: 'medio', m: a, ini: 0, fin: 2, t0: 0.2, t1: 1.5, z: 0.4, forma: 'circulo', croma: { c: '#ff0000', s: 0.2, b: 0.1 }, ent: 'zoom' }, { tipo: 'censura', t0: 0, t1: 1, w: 0.3, h: 0.3, modo: 'borroso' }], audios: [{ m: s, ini: 0, fin: 3, t0: 0.3, bajar: true, fs: 0.5 }] };
  const total = M.limpiar(p, m.medios).total;
  for (const tipo of ['video', 'audio']) {
    V.exportar(m, p, { corto: 360, tipo });
    assert.throws(() => V.exportar(m, p, { corto: 360 }), /Ya se está haciendo/);
    await m.final.lista;
    assert.equal(m.final.estado, 'listo');
    const d = await V.probar(m.final.ruta);
    assert.ok(Math.abs(d.dur - total) < 0.06, `${tipo} ${d.dur} ${total}`);
    assert.deepEqual([d.video, d.audio], [tipo === 'video', true]);
    if (tipo === 'video') assert.deepEqual([d.ancho, d.alto], [360, 360]);
  }
  assert.equal(fs.readdirSync(m.carpeta).some(f => /^final-[0-9a-f]+$/.test(f)), false, 'no quedan archivos de apoyo');
  const i = V.derivar(m, a, 'invertir', 0.5, 1.8);
  await m.medios[i].lista;
  assert.ok(Math.abs(m.medios[i].dur - 1.3) < 0.1);
  V.exportar(m, p, { corto: 1080 });
  V.cancelar(m);
  await m.final.lista;
  assert.equal(m.final.estado, 'cancelado');
  assert.throws(() => V.exportar(m, { clips: [] }, {}), /Añade al menos/);
  assert.throws(() => construir(M.limpiar({}, {}), {}, {}), /ningún clip/);
  V.cerrar('final');
});

test('la subida por trozos sigue desde donde iba y no pasa de lo anunciado', async () => {
  const m = V.mesa('sube'), b = fs.readFileSync(SON), k = V.empezarSubida(m, 'canción.mp3', b.length), mitad = b.length >> 1;
  assert.equal(V.seguirSubida(m, k, 0, b.subarray(0, mitad)).van, mitad);
  assert.equal(V.seguirSubida(m, k, 0, b.subarray(0, mitad)).van, mitad, 'un trozo repetido no se suma');
  assert.throws(() => V.seguirSubida(m, k, mitad, b), /no llegó bien/);
  const r = V.seguirSubida(m, k, mitad, b.subarray(mitad));
  await m.medios[r.medio].lista;
  assert.equal(m.medios[r.medio].estado, 'listo');
  assert.throws(() => V.empezarSubida(m, 'x', 400 * 1024 * 1024), /pesa demasiado/);
  assert.throws(() => V.empezarSubida(m, 'x', -1), /vacío/);
  V.cerrar('sube');
});

test('con el enlace cada quien ve solo lo suyo, y el resultado solo va a su grupo o a su privado', async () => {
  let puerto;
  const antes = Tunel.abrirTunel;
  Tunel.abrirTunel = async p => { puerto = p; return { url: `http://localhost:${p}/`, proceso: new (require('node:events'))(), cerrar() {} }; };
  const enviados = [], meta = { id: 'g@g.us', subject: 'Grupo', participants: [{ id: '111@lid', admin: null }, { id: '222@lid', admin: null }] };
  const sock = { user: { id: '9@s.whatsapp.net' }, groupMetadata: async () => meta, sendMessage: async (j, c) => { enviados.push([j, c]); } };
  Sitio.preparar(() => sock, () => null);
  const relay = U.relayPrivadoEnGrupo, bajar = U.downloadMediaTo, mensajes = [];
  U.relayPrivadoEnGrupo = async (s, g, j, c) => { mensajes.push([g, j, leer(c)]); };
  U.downloadMediaTo = async (media, tipo, f) => fs.copyFileSync(VIDEO, f);
  try {
    const entrar = async quien => {
      await comando.run({ sock, groupJid: 'g@g.us', senderJid: quien, reply: async () => {}, msg: { message: { extendedTextMessage: { contextInfo: { quotedMessage: { videoMessage: {} } } } } } });
      const clave = /#clave=([0-9a-f]+)/.exec(mensajes.at(-1)[2])[1], cab = { 'content-type': 'application/json', 'x-panel': '1' };
      const r = await fetch(`http://127.0.0.1:${puerto}/api/entrar`, { method: 'POST', headers: cab, body: JSON.stringify({ clave }) }), cookie = r.headers.get('set-cookie').split(';')[0];
      return async (ruta, datos, extra) => { const q = await fetch(`http://127.0.0.1:${puerto}${ruta}`, { method: datos ? 'POST' : 'GET', headers: { ...cab, cookie, ...extra }, body: datos && JSON.stringify(datos) }); return { s: q.status, h: q.headers, j: q.headers.get('content-type')?.includes('json') ? await q.json() : await q.arrayBuffer() }; };
    };
    const ana = await entrar('111@lid'), eva = await entrar('222@lid');
    assert.deepEqual(mensajes.map(x => x.slice(0, 2)), [['g@g.us', '111@lid'], ['g@g.us', '222@lid']], 'el enlace le llega solo a quien lo pidió');
    const listo = async q => { for (;;) { const { j } = await q('/api/estado?todo=1'); if (j.medios[0]?.estado === 'listo') return j; await U.sleep(50); } };
    const j = await listo(ana), id = j.medios[0].id;
    assert.equal(j.grupo, 'Grupo');
    assert.equal(JSON.stringify(j).includes(U.DATA_DIR), false, 'no enseña rutas del servidor');
    const trozo = await ana(`/api/medio/${id}`, null, { range: 'bytes=0-9' });
    assert.deepEqual([trozo.s, trozo.j.byteLength, /^bytes 0-9\//.test(trozo.h.get('content-range'))], [206, 10, true]);
    assert.equal((await eva(`/api/medio/${id}`)).s, 404);
    assert.equal((await fetch(`http://127.0.0.1:${puerto}/api/medio/${id}`)).status, 401);
    const exp = await ana('/api/exportar', { proyecto: { clips: [{ m: id, ini: 0, fin: 1 }] }, corto: 360 });
    assert.equal(exp.s, 200);
    await V.mesa('111@lid').final.lista;
    const f = exp.j.id, mandar = (a, x = {}) => ana('/api/enviar', { id: f, a, ...x });
    assert.equal((await eva(`/api/final?id=${f}`)).s, 404);
    assert.match((await ana(`/api/final?id=${f}&bajar=1`)).h.get('content-disposition'), /attachment; filename="video-/);
    meta.announce = true;
    assert.match((await mandar('grupo')).j.error, /cerrado/);
    meta.announce = false;
    U.mutedUsers['g@g.us:111@lid'] = true;
    assert.match((await mandar('grupo')).j.error, /silenciado/);
    delete U.mutedUsers['g@g.us:111@lid'];
    const gente = meta.participants; meta.participants = [];
    assert.match((await mandar('grupo')).j.error, /Ya no estás/);
    meta.participants = gente;
    assert.equal(enviados.length, 0);
    const [r1, r2] = await Promise.all([mandar('grupo', { pie: 'Hola', grupo: 'otro@g.us' }), mandar('grupo')]);
    assert.deepEqual([r1.s, r2.s].sort(), [200, 400], 'dos toques seguidos lo mandan una vez');
    assert.equal((await mandar('privado')).s, 200);
    assert.equal((await mandar('otro@g.us')).s, 400);
    assert.deepEqual(enviados.map(([d]) => d), ['g@g.us', '111@lid']);
    assert.match(enviados[0][1].caption, /Video de @111$/);
    // Como video o como archivo: se elige, y si WhatsApp no deja el video se avisa
    const fin = V.mesa('111@lid').final, enviar = sock.sendMessage, peso = fin.bytes, de = async () => (await ana('/api/estado')).j.final;
    assert.ok(enviados[0][1].video);
    assert.equal((await mandar('grupo', { como: 'archivo' })).s, 200);
    assert.ok(enviados[2][1].document && /\.mp4$/.test(enviados[2][1].fileName));
    assert.equal((await mandar('grupo', { como: 'archivo' })).s, 400, 'cada forma, una vez');
    fin.enviado = {}; fin.bytes = 65 * 1024 * 1024;
    assert.match((await mandar('privado', { como: 'video' })).j.error, /más de 64 MB/);
    assert.equal((await mandar('privado')).s, 200);
    assert.ok(enviados[3][1].document, 'sin decir nada, el que pesa va como archivo');
    fin.enviado = {}; fin.bytes = peso;
    const callar = console.error; console.error = () => {};
    sock.sendMessage = async () => { throw Object.assign(Error('Connection Closed'), { output: { statusCode: 428 } }); };
    assert.match((await mandar('privado', { como: 'video' })).j.error, /perdió la conexión/);
    assert.ok(!(await de()).sinVideo);
    sock.sendMessage = async () => { throw Error('Media upload failed on all hosts'); };
    assert.match((await mandar('privado', { como: 'video' })).j.error, /como archivo/);
    console.error = callar;
    assert.deepEqual([(await de()).sinVideo, (await de()).enviado], [true, {}]);
    sock.sendMessage = enviar;
    Sitio.ia = async () => 'Claro: [{"o":"dividir","t":1}, 5]';
    assert.deepEqual((await ana('/api/ia', { texto: 'corta' })).j.ordenes, [{ o: 'dividir', t: 1 }]);
    assert.equal((await ana('/api/salir', {})).s, 200);
    assert.equal((await ana('/api/estado')).s, 401);
  } finally { Tunel.abrirTunel = antes; U.relayPrivadoEnGrupo = relay; U.downloadMediaTo = bajar; Sitio.cerrar(); V.cerrar('111@lid'); V.cerrar('222@lid'); }
});

test('cada sonido empieza donde se puso, lleve lo que lleve', async () => {
  const m = V.mesa('sitio');
  hacer(aqui('mudo.mp4'), '-f', 'lavfi', '-i', 'color=s=64x64:r=30:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p');
  hacer(aqui('largo.mp4'), '-f', 'lavfi', '-i', 'color=s=64x64:r=30:d=4', '-f', 'lavfi', '-i', 'sine=d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p');
  const [v, s, l] = await Promise.all(['mudo.mp4', 's.mp3', 'largo.mp4'].map(x => poner(m, aqui(x))));
  const casos = { normal: {}, velocidad: { vel: 1.5 }, lento: { vel: 0.5 }, voz: { voz: 'grave' }, robot: { voz: 'robot' }, ruido: { ruido: true }, baja: { vel: 1.2, bajar: true }, recortado: { m: l, ini: 1.5, fin: 4 } };
  for (const [n, o] of Object.entries(casos)) for (const capa of n === 'baja' ? [false] : [false, true]) {
    const x = { m: capa ? l : s, ini: 0, fin: 3, t0: 1.2, t1: 3, ...o };
    V.exportar(m, { clips: [{ m: v, ini: 0, fin: 3 }], [capa ? 'capas' : 'audios']: [x] }, { corto: 360, tipo: 'audio' });
    await m.final.lista;
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', m.final.ruta, '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
    const primero = Array.from({ length: b.length >> 1 }, (_, i) => b.readInt16LE(i * 2)).findIndex(q => Math.abs(q) > 300) / 8000;
    assert.ok(Math.abs(primero - 1.2) < 0.12, `${n}${capa ? ' en capa' : ''}: suena en ${primero}`);
  }
  V.cerrar('sitio');
});

test('las canciones de YouTube se buscan y se ponen como sonido', async () => {
  const YouTube = require('../lib/youtube'), antes = YouTube.ytdlpYouTube, pedidos = [], m = V.mesa('musica');
  YouTube.ytdlpYouTube = async args => {
    pedidos.push(args);
    if (args.includes('-J')) return JSON.stringify({ entries: [{ id: 'abcdefghijk', title: 'Una <b>canción', channel: 'Alguien', duration: 200 }, { id: 'abcdefghij2', title: 'Muy larga', duration: 9999 }, { id: 'abcdefghij3', title: 'En vivo', duration: 100, live_status: 'is_live' }, { id: '../../etc', title: 'x', duration: 5 }] });
    fs.copyFileSync(VIDEO, args[args.indexOf('-o') + 1].replace('%(ext)s', 'webm')); // aunque llegue con imagen, solo se usa el sonido
    return '';
  };
  try {
    assert.deepEqual(await V.buscarYouTube('  una   canción '), [{ id: 'abcdefghijk', titulo: 'Una bcanción', autor: 'Alguien', dur: 200 }]);
    assert.equal(pedidos[0].at(-1), 'ytsearch12:una canción');
    await V.buscarYouTube('https://youtu.be/abcdefghijk?si=x');
    assert.equal(pedidos[1].at(-1), 'https://www.youtube.com/watch?v=abcdefghijk');
    await assert.rejects(V.buscarYouTube('http://169.254.169.254/'), /enlace de YouTube/);
    await assert.rejects(V.buscarYouTube(''), /Escribe/);
    assert.throws(() => V.bajarYouTube(m, '--exec=ls', 'x'), /no se puede usar/);
    const i = V.bajarYouTube(m, 'abcdefghijk', 'Mi canción');
    await m.medios[i].lista;
    assert.deepEqual([m.medios[i].estado, m.medios[i].tipo, m.medios[i].nombre], ['listo', 'audio', 'Mi canción']);
    // Escuchar antes de elegir: se baja una vez y luego se aprovecha
    const van = pedidos.length, [p] = await Promise.all([V.previa(m, 'abcdefghij9'), V.previa(m, 'abcdefghij9')]);
    assert.ok(fs.existsSync(p.ruta));
    const u = V.bajarYouTube(m, 'abcdefghij9', 'Oída');
    await m.medios[u].lista;
    assert.deepEqual([m.medios[u].estado, m.medios[u].tipo, pedidos.length], ['listo', 'audio', van + 1]);
    await assert.rejects(V.previa(m, '../../../etc'), /no se puede/);
    for (let n = 0; n < 8; n++) await V.previa(m, `otracancio${n}`);
    assert.ok(m.previas.size <= 6 && !fs.existsSync(p.ruta) && m.medios[u].estado === 'listo');
    const k = V.bajarYouTube(m, 'abcdefghijk', 'Mi video', 'video');
    await m.medios[k].lista;
    assert.deepEqual([m.medios[k].estado, m.medios[k].tipo], ['listo', 'video']);
    assert.ok(pedidos.at(-1).includes('--merge-output-format'));
    YouTube.ytdlpYouTube = async () => { throw new Error("Sign in to confirm you're not a bot"); };
    const j = V.bajarYouTube(m, 'abcdefghijk', 'x');
    await m.medios[j].lista;
    assert.match(m.medios[j].error, /bloqueando/);
  } finally { YouTube.ytdlpYouTube = antes; V.cerrar('musica'); }
});

test('stickers de StickerLy y Telegram: se buscan, se filtran y los animados se mueven y se repiten', async t => {
  const sharp = require('sharp'), { gzipSync } = require('node:zlib'), { Readable } = require('node:stream');
  const Stellar = require('../lib/stellarwa'), Http = require('../lib/http-publico');
  const consultas = [], cuadro = c => sharp({ create: { width: 64, height: 64, channels: 4, background: c } }).composite([{ input: Buffer.from('<svg width="64" height="64"><rect width="64" height="20" fill="#000"/></svg>'), blend: 'dest-out' }]).raw().toBuffer();
  // 0,4 s rojo y 0,4 s azul, con la parte de arriba transparente
  const vivo = await sharp(Buffer.concat([await cuadro('#ff0000'), await cuadro('#0000ff')]), { raw: { width: 64, height: 128, channels: 4, pageHeight: 64 } }).webp({ lossless: true, loop: 0, delay: [400, 400] }).toBuffer();
  const quieto = await sharp({ create: { width: 90, height: 60, channels: 4, background: '#00ff0080' } }).webp().toBuffer();
  const fijo = k => ({ a: 0, k }), tgs = gzipSync(JSON.stringify({ v: '5.7.4', fr: 60, ip: 0, op: 60, w: 512, h: 512, assets: [], layers: [{ ty: 4, ind: 1, ip: 0, op: 60, st: 0, ks: { o: fijo(100), r: fijo(0), a: fijo([0, 0]), s: fijo([100, 100]), p: { a: 1, k: [{ t: 0, s: [100, 256], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 60, s: [400, 256] }] } }, shapes: [{ ty: 'gr', it: [{ ty: 'el', p: fijo([0, 0]), s: fijo([300, 300]) }, { ty: 'fl', c: fijo([1, 0, 0, 1]), o: fijo(100) }, { ty: 'tr', p: fijo([0, 0]), a: fijo([0, 0]), s: fijo([100, 100]), r: fijo(0), o: fijo(100) }] }] }] }));
  hacer(aqui('t.webm'), '-f', 'lavfi', '-i', 'testsrc2=s=512x512:r=30:d=1,format=yuva420p', '-c:v', 'libvpx-vp9', '-deadline', 'realtime');
  t.mock.method(Http, 'abrirHttp', async url => ({ res: Object.assign(Readable.from([url.endsWith('vivo') ? vivo : quieto]), { statusCode: url.endsWith('roto') ? 404 : 200 }), url }));
  t.mock.method(Stellar, 'consultar', async (ruta, p) => {
    consultas.push(ruta);
    if (ruta === '/stickerly/search') return { json: { resultados: [{ name: 'Gatos', author: 'Ana', stickerCount: 3, isAnimated: true, url: 'https://sticker.ly/s/ABC123' }, { name: 'h3ntai', author: 'x', url: 'https://sticker.ly/s/MALO12' }] } };
    if (ruta === '/stickerly/detail') return { json: { detalles: p.url.endsWith('MALO12') ? { name: 'porno', stickers: [{ imageUrl: 'x' }] } : { name: 'Gatos', stickers: [{ imageUrl: 'https://x.test/vivo', isAnimated: true }, { imageUrl: 'https://x.test/quieto' }, { imageUrl: 'https://x.test/roto' }] } } };
    if (ruta === '/telegram/search') return { json: { result: { results: [{ title: 'Perros', addUrl: 'https://t.me/addstickers/Perros_1', stickerCount: 2, type: 'animated' }, { title: 'x', isNsfw: true, addUrl: 'https://t.me/addstickers/Malo' }] } } };
    return { json: { result: { pack: { title: 'Perros', type: 'animated' }, links: [{ url: 'https://api.fstik.app/tgs' }, { url: 'https://api.fstik.app/webm', status: 200 }, { url: 'http://127.0.0.1/x' }] } } };
  });
  const original = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (u, o) => (String(u).startsWith('https://api.fstik.app') ? Promise.resolve({ ok: true, body: [String(u).endsWith('tgs') ? tgs : fs.readFileSync(aqui('t.webm'))] }) : original(u, o)));
  t.mock.method(console, 'warn', () => {}); t.mock.method(console, 'error', () => {});
  // Estos módulos toman las funciones al cargarse: se cargan otra vez con las simuladas
  for (const n of ['../lib/videoweb-stickers', '../plugins/buscarsticker', '../plugins/tsearch']) delete require.cache[require.resolve(n)];
  const S = require('../lib/videoweb-stickers'), m = V.mesa('pega');
  try {
    assert.deepEqual(await S.buscar('ly', 'gatos'), [{ codigo: 'ABC123', nombre: 'Gatos', n: 3, animado: true, autor: 'Ana' }]);
    assert.deepEqual((await S.buscar('tg', 'perros')).map(p => p.codigo), ['Perros_1']);
    await assert.rejects(S.buscar('ly', 'p0rno'), /no se puede/i);
    await assert.rejects(S.buscar('tg', 'hentai'), /no se puede/i);
    await assert.rejects(S.buscar('constructor', 'x'), /StickerLy/);
    await assert.rejects(S.abrir('ly', 'MALO12'), /permitido/);
    assert.throws(() => S.abrir('ly', '../../x'), /no existe/);
    assert.equal(await S.mini('ly', 'ABC123', 0), null, 'sin abrir el pack no hay miniaturas');
    await Promise.all([S.abrir('ly', 'ABC123'), S.abrir('ly', 'ABC123'), S.abrir('tg', 'Perros_1')]);
    assert.equal(consultas.filter(c => c === '/stickerly/detail').length, 2);
    for (const [d, c, n] of [['ly', 'ABC123', 0], ['tg', 'Perros_1', 0], ['tg', 'Perros_1', 1]]) assert.equal((await sharp(await S.mini(d, c, n)).metadata()).width, 160);
    assert.equal(await S.mini('ly', 'ABC123', 2), null);
    assert.equal(await S.mini('tg', 'Perros_1', 2), null, 'solo los servidores conocidos');
    await assert.rejects(S.poner(m, 'ly', 'ABC123', 2), /Prueba con otro/);
    await assert.rejects(S.poner(m, 'ly', 'ABC123', 99), /ya no está/);
    const [a, q, x, w] = await Promise.all([S.poner(m, 'ly', 'ABC123', 0), S.poner(m, 'ly', 'ABC123', 1), S.poner(m, 'tg', 'Perros_1', 0), S.poner(m, 'tg', 'Perros_1', 1)]);
    for (const i of [a, q, x, w]) { await m.medios[i].lista; assert.deepEqual([m.medios[i].estado, m.medios[i].tipo], ['listo', 'imagen']); }
    assert.equal(m.medios[a].anim.n, 12); assert.ok(!m.medios[q].anim && m.medios[x].anim.n === 15 && m.medios[w].anim.n === 15);
    assert.deepEqual([m.medios[x].ancho, m.medios[w].ancho], [512, 512]);
    // En el final se repite cada 0,8 s y deja ver el fondo donde es transparente
    const base = await poner(m, VIDEO);
    for (const forma of ['', 'redondo']) {
      V.exportar(m, { formato: '1:1', fondo: { tipo: 'color', color: '#ffffff' }, clips: [{ m: base, ini: 0, fin: 2, z: 0.05, y: 0.45 }], capas: [{ tipo: 'medio', m: a, t0: 0, t1: 2, ini: 0, fin: 2, z: 0.5, forma }] }, { corto: 360 });
      await m.final.lista;
      assert.equal(m.final.estado, 'listo', m.final.error);
      const punto = (s, y) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(s), '-i', m.final.ruta, '-frames:v', '1', '-vf', `crop=4:4:178:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])];
      for (const [s, c] of [[0.2, 0], [0.6, 2], [1, 0], [1.4, 2], [1.8, 0]]) { const p = punto(s, 220); assert.ok(p[c] > 200 && p[2 - c] < 60, `${forma} ${s}: ${p}`); }
      assert.ok(punto(0.2, 110).every(v => v > 235), 'arriba es transparente');
    }
  } finally { V.cerrar('pega'); }
});

test('subtítulos: se agrupan, se reparten y se limpian', () => {
  const S = require('../panel/video-subs'), w = (t, a, b, f) => ({ w: t, a, b, ...(f && { f: 1 }) });
  const l = [w('Hola', 0, 0.3), w('chicas', 0.3, 0.8, 1), w('hoy', 0.9, 1.1), w('les', 1.1, 1.3), w('cuento', 1.3, 1.8), w('algo', 1.8, 2.1), w('final', 3.5, 4)];
  assert.deepEqual(S.agrupar(l, 3).map(S.texto), ['Hola chicas', 'hoy les cuento', 'algo', 'final']);
  const f = S.agrupar(l, 3); for (let i = 1; i < f.length; i++) assert.ok(f[i].t0 >= f[i - 1].t1);
  assert.deepEqual(S.repartir('Hola amigas', 0, 1, f[0].p).map(x => x.a), [0, 0.3], 'mismo número de palabras, mismos tiempos');
  assert.equal(S.repartir('una dos tres', 0, 3).length, 3);
  assert.equal(S.limpiar(null), null); assert.equal(S.limpiar({ frases: [{ t0: 0, t1: 1, p: [{ w: '  ' }] }] }), null);
  const s = S.limpiar({ estilo: 'constructor', tam: 99, color: 'red;x', fuente: '../x', frases: [{ t0: 5, t1: 6, p: [{ w: 'b', a: 1, b: 99 }] }, { t0: 0, t1: 5.5, p: [{ w: 'a', a: 0, b: 1, x: 1 }] }, 'x'] });
  assert.deepEqual([s.estilo, s.tam, s.color, s.fuente, s.frases.length, s.frases[1].t0, s.frases[1].p[0]], ['resalta', 0.2, '', '', 2, 5.5, { w: 'b', a: 5, b: 6 }]);
  assert.deepEqual(V.conSignos({ texto: '<|speaker:0|> Hola, chicas. ¿Están listas?', palabras: [w('Hola', 0, 0.2), w('chicas', 0.2, 0.6), w('Están', 1, 1.2), w('listas', 1.2, 1.5)] }).map(x => x.w + (x.f ? '|' : '')), ['Hola', 'chicas|', '¿Están', 'listas?|']);
});

test('subtítulos automáticos y voces: se oye el video montado, y salen dibujados en el final', async t => {
  const Fish = require('../lib/fishaudio'), S = require('../panel/video-subs'), oidos = [], m = V.mesa('subs');
  t.mock.method(Fish, 'fishASR', async b => { oidos.push(b.length); return { texto: 'Hola a todos.', palabras: [{ w: 'Hola', a: 0.1, b: 0.5 }, { w: 'a', a: 0.5, b: 0.6 }, { w: 'todos', a: 0.6, b: 1.2 }] }; });
  try {
    hacer(aqui('gris.mp4'), '-f', 'lavfi', '-i', 'color=0x404040:s=360x640:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p');
    const v = await poner(m, aqui('gris.mp4')), p = { clips: [{ m: v, ini: 0, fin: 2 }] };
    let pedido = 0; const k = V.oir(m, p, 'videos', s => { pedido = s; });
    assert.throws(() => V.oir(m, p, 'videos'), /Ya estoy escuchando/);
    await m.oido.lista;
    assert.deepEqual([Math.round(pedido), V.verOido(m, k).estado, V.verOido(m, k).palabras.length], [2, 'listo', 3]);
    assert.ok(oidos[0] > 5000 && oidos[0] < 40000);
    assert.throws(() => V.verOido(m, 'otro'), /ya no está/);
    assert.throws(() => V.oir(m, { clips: [{ m: v, ini: 0, fin: 2, mudo: true }] }, 'videos'), /no tienen sonido/);
    assert.throws(() => V.oir(m, p, 'videos', () => { throw new V.ErrorVideo('tope'); }), /tope/);
    p.subs = { ...S.nuevos(S.agrupar(m.oido.palabras, 3)), estilo: 'burbuja', tam: 0.1, y: 0 };
    V.exportar(m, { ...p }, { corto: 360 }); await m.final.lista;
    assert.equal(m.final.estado, 'listo');
    const luz = (s, y) => execFileSync('ffmpeg', ['-v', 'error', '-ss', String(s), '-i', m.final.ruta, '-frames:v', '1', '-vf', `crop=200:16:80:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])[0];
    assert.ok(luz(0.8, 296) > 120, 'la burbuja está en el centro'); assert.ok(luz(0.8, 100) < 80); assert.ok(luz(1.9, 296) < 80, 'y se va');
    V.exportar(m, p, { corto: 360 }); V.cancelar(m); await m.final.lista; assert.equal(m.final.estado, 'cancelado');
  } finally { V.cerrar('subs'); }
});

test('recortar la imagen: se comprueba, cambia la forma y sale el trozo elegido', async () => {
  const Mo = require('../panel/video-modelo'), medios = { a: { tipo: 'imagen', ancho: 400, alto: 200 } }, con = (rec, x = {}) => Mo.limpiar({ clips: [{ m: 'a', ini: 0, fin: 1, rec, ...x }] }, medios);
  assert.equal(con(null).clips[0].rec, null); assert.equal(con({ x: 0, y: 0, w: 1, h: 1 }).clips[0].rec, null); assert.equal(con('x').clips[0].rec, null);
  assert.deepEqual(con({ x: 9, y: -1, w: 0.5, h: '1;x' }).clips[0].rec, { x: 0.5, y: 0, w: 0.5, h: 1 });
  assert.deepEqual(Mo.medidas(con({ x: 0.5, y: 0, w: 0.5, h: 1 }), medios, 360), { W: 360, H: 360 });
  assert.deepEqual(Mo.medidas(con({ x: 0, y: 0, w: 1, h: 0.5 }, { ang: 90 }), medios, 360), { W: 360, H: 1080 }, 'girado');
  const m = V.mesa('rec');
  try {
    // Cuatro cuartos de distinto gris: 0, 80, 160 y 240
    hacer(aqui('cuartos.png'), '-f', 'lavfi', '-i', "color=black:s=400x200,format=gray,geq=lum='80*gte(X,200)+160*gte(Y,100)'", '-frames:v', '1');
    const v = await poner(m, aqui('cuartos.png'));
    const luz = async p => { V.exportar(m, p, { corto: 360 }); await m.final.lista; assert.equal(m.final.estado, 'listo'); return execFileSync('ffmpeg', ['-v', 'error', '-i', m.final.ruta, '-frames:v', '1', '-vf', 'scale=2:2:flags=area:out_range=pc,format=gray', '-f', 'rawvideo', '-']); };
    const clip = { m: v, ini: 0, fin: 0.5, rec: { x: 0.5, y: 0, w: 0.5, h: 0.5 } };
    for (const l of await luz({ clips: [clip] })) assert.ok(Math.abs(l - 80) < 12, `clip ${l}`);
    // Encima, recortado y con giro
    const l = await luz({ clips: [{ ...clip, rec: null }], capas: [{ tipo: 'medio', m: v, ini: 0, fin: 1, t0: 0, t1: 1, z: 1, ang: 180, rec: { x: 0, y: 0.5, w: 1, h: 0.5 } }] });
    assert.ok(l.every(x => x > 60), [...l].join());
  } finally { V.cerrar('rec'); }
});
