require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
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
  U.relayPrivadoEnGrupo = async (s, g, j, c) => { mensajes.push([g, j, c.extendedTextMessage.text]); };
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
