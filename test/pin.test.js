require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Readable } = require('node:stream');
const vm = require('node:vm');
const sharp = require('sharp');
const { generateWAMessageContent, proto } = require('@whiskeysockets/baileys');

function cargar(archivo, requireLocal, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(require.resolve(archivo), 'utf8'), {
    module, require: id => requireLocal[id] ?? require(id),
    Buffer, AbortSignal, URL, URLSearchParams, ...globals,
  });
  return module.exports;
}

test('pinvideo descarta un archivo dañado y envía un MP4 reproducible', {
  skip: !['ffmpeg', 'ffprobe'].every(bin => spawnSync(bin, ['-version']).status === 0),
}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'waos-pinvideo-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const webm = join(dir, 'fuente.webm');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x48:r=12',
    '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '0.5', '-threads', '1', '-c:v', 'libvpx-vp9',
    '-c:a', 'libopus', webm]);
  const intentos = [];
  const respuestas = [];
  const plugin = cargar('../plugins/pinvideo', {
    '../lib/stellarwa': {
      esInapropiado: () => false,
      consultar: async () => ({ json: { data: { videos: [
        { dl: 'https://example.test/corrupto' }, { dl: 'https://example.test/valido', title: 'Ranma' },
      ] } } }),
    },
    '../lib/ffmpeg': { FFMPEG: 'ffmpeg' },
    '../lib/utils': { TMP_DIR: dir },
    '../lib/http-publico': {
      limitarFlujo: require('../lib/http-publico').limitarFlujo,
      abrirHttp: async url => {
        intentos.push(url);
        const datos = url.endsWith('/corrupto') ? Buffer.from('\0\0\0\x18ftypisom') : readFileSync(webm);
        return { res: Object.assign(Readable.from([datos]), { statusCode: 200, headers: {} }) };
      },
    },
  }, { Math: { random: () => 0.5 } });
  await plugin.run({ args: ['Ranma'], reply: async contenido => {
    if (contenido.video) {
      const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', contenido.video.url]));
      assert.deepEqual(streams.map(({ codec_name }) => codec_name), ['h264', 'aac']);
      assert.equal(streams[0].pix_fmt, 'yuv420p');
      assert.equal(contenido.mimetype, 'video/mp4');
    }
    respuestas.push(contenido);
  } });
  assert.deepEqual(intentos, ['https://example.test/corrupto', 'https://example.test/valido']);
  assert.equal(respuestas.length, 1);
  assert.equal(respuestas[0].caption, 'Ranma');
  assert.deepEqual(readdirSync(dir), ['fuente.webm']);
});

test('Stellarwa usa POST para Pinterest y mantiene GET en las consultas existentes', async () => {
  const peticiones = [];
  const api = cargar('../lib/stellarwa', { './utils': { loadJSON: () => null, saveJSON() {} } }, {
    process: { env: { STELLARWA_KEY: 'clave-de-prueba' } },
    fetch: async (url, opciones) => {
      peticiones.push({ url: new URL(url), opciones });
      return new Response(JSON.stringify({ data: [] }), { headers: { 'content-type': 'application/json' } });
    },
  });

  await api.consultar('/search/pinterest', { query: 'árbol & flores' }, { method: 'POST' });
  await api.consultar('/search/pinterestvideo', { query: 'flores' });
  const [pin, video] = peticiones;
  assert.equal(pin.url.pathname, '/search/pinterest');
  assert.equal(pin.url.searchParams.get('query'), 'árbol & flores');
  assert.equal(pin.url.searchParams.get('key'), 'clave-de-prueba');
  assert.equal(pin.opciones.method, 'POST');
  assert.equal(pin.opciones.headers['Content-Type'], 'application/json');
  assert.equal(video.opciones.method, 'GET');
});

test('el filtro de Pinterest distingue una x entre nombres de la secuencia xxx', () => {
  const U = cargar('../lib/utils', {
    fs: { existsSync: () => true, readdirSync: () => [] },
    './ffmpeg': {},
    './datos': { DATA_DIR: '/virtual', iniciarDatos() {}, leerJSON: (_ruta, defecto) => defecto },
  }, { process: { env: {} } });
  const { esInapropiado } = cargar('../lib/stellarwa', { './utils': U });
  assert.equal(esInapropiado('Ranma x Akane'), false);
  assert.equal(esInapropiado('X-Men'), false);
  assert.equal(esInapropiado('X.X X'), true);
  assert.equal(esInapropiado('xxx'), true);
  assert.equal(esInapropiado('p0rn'), true);
});

test('pin busca y descarga imágenes HD, agrupándolas en un álbum de WhatsApp', async () => {
  const jpeg = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const jpegHD = await sharp({ create: { width: 2048, height: 1365, channels: 3, background: 'green' } }).jpeg().toBuffer();
  const cdn = 'https://i.pinimg.com';
  const a = `${cdn}/736x/a.jpg`;
  const b = `${cdn}/736x/b.jpg`;
  const c = `${cdn}/736x/c.webp`;
  const originalA = `${cdn}/originals/a-hd.jpg`;
  const originalC = `${cdn}/originals/c.webp`;
  const pinA = 'https://www.pinterest.com/pin/123/';
  const pinC = 'https://www.pinterest.com/pin/555555555/';
  const descargadas = [];
  const consultas = [];
  const respuestas = [];
  const publicados = [];
  let unaImagen = false;
  let sinResultados = false;
  const locales = {
    '../lib/stellarwa': {
      esInapropiado: query => query === 'bloqueada',
      async consultar(ruta, params, { method }) {
        consultas.push([ruta, { ...params }]);
        if (ruta === '/dl/pinterest') {
          if (params.url === pinA) return { json: { data: { images: [a, originalA] } } };
          assert.equal(params.url, pinC);
          throw new Error('Sin original en la API');
        }
        assert.equal(ruta, '/search/pinterest');
        assert.equal(params.query, 'flores azules');
        assert.equal(method, 'POST');
        return { json: { data: { results: sinResultados ? [] : unaImagen ? [a] : [
          { link: `${pinA}?tracking=1`, images: [a, a.replace('736x', '236x')] },
          a,
          { image: b }, { pin_id: '555555555', image: c }, { image: 'https://otra.test/foto.jpg' },
        ] } } };
      },
    },
    '../lib/utils': { aPrefijo: texto => texto },
    '../lib/http-publico': {
      limitarFlujo: require('../lib/http-publico').limitarFlujo,
      async abrirHttp(url) {
        descargadas.push(url);
        if (url !== originalA && url !== originalC && !(unaImagen && url === a)) throw new Error('Sin imagen');
        return { res: Object.assign(Readable.from([url === originalA ? jpegHD : jpeg]), { statusCode: 200, headers: {} }) };
      },
    },
  };
  for (const m of ['stellarwa', 'http-publico']) locales[`./${m}`] = locales[`../lib/${m}`];
  locales['../lib/pinterest'] = cargar('../lib/pinterest', locales);
  const plugin = cargar('../plugins/pin', locales);
  const key = { id: 'album', remoteJid: 'grupo@g.us', fromMe: true };
  const ctx = { reply: async (contenido, opts) => {
    if (contenido.text) return respuestas.push(contenido.text);
    const mensaje = await generateWAMessageContent(contenido, {
      ...opts,
      upload: async () => ({ mediaUrl: 'https://example.test/imagen', directPath: '/imagen' }),
    });
    publicados.push(proto.Message.decode(proto.Message.encode(mensaje).finish()));
    return { key };
  } };
  await plugin.run({ ...ctx, args: [] });
  assert.match(respuestas.pop(), /^❌.*!pin/);
  await plugin.run({ ...ctx, args: ['bloqueada'] });
  assert.match(respuestas.pop(), /^❌.*no está permitida/);
  assert.deepEqual(consultas, []);
  assert.deepEqual(descargadas, []);
  await plugin.run({ ...ctx, args: ['flores', 'azules'] });
  assert.deepEqual(respuestas, []);
  assert.deepEqual(consultas, [
    ['/search/pinterest', { query: 'flores azules' }],
    ['/dl/pinterest', { url: pinA }],
    ['/dl/pinterest', { url: pinC }],
  ]);
  assert.deepEqual(descargadas.sort(), [originalA, originalC, b, `${cdn}/originals/b.jpg`].sort());
  assert.equal(publicados.length, 3);
  const [album, ...imagenes] = publicados;
  assert.equal(album.albumMessage.expectedImageCount, 2);
  assert.equal(imagenes[0].imageMessage.width, 2048);
  assert.ok(imagenes.every(m => m.messageContextInfo?.messageAssociation?.parentMessageKey?.id === key.id));
  assert.ok(publicados.every(m => !m.interactiveMessage));

  unaImagen = true;
  publicados.length = 0;
  await plugin.run({ ...ctx, args: ['flores', 'azules'] });
  assert.match(respuestas.pop(), /Ya salieron todas/);
  assert.equal(publicados.length, 1);
  assert.ok(publicados[0].imageMessage);
  assert.ok(!publicados[0].messageContextInfo?.messageAssociation);

  sinResultados = true;
  publicados.length = 0;
  await plugin.run({ ...ctx, args: ['flores', 'azules'] });
  assert.equal(publicados.length, 0);
  assert.match(respuestas.pop(), /^❌.*No encontré imágenes/);
});

test('pin no repite imágenes en el mismo chat, ni con dos pedidos a la vez', async () => {
  const pedidas = [], enviadas = [];
  const foto = (q, n) => ({ fotos: [`https://i.pinimg.com/736x/${q}-${n}.jpg`] });
  const { clavesDe } = require('../lib/pinterest');
  const plugin = cargar('../plugins/pin', {
    '../lib/stellarwa': { esInapropiado: () => false },
    '../lib/utils': { aPrefijo: t => t },
    '../lib/pinterest': {
      clavesDe,
      buscar: async q => { pedidas.push(q); return Array.from({ length: 20 }, (_, n) => foto(q.replace(/ /g, '_'), n)); },
      preparar: async r => (/Monica-3\./.test(r.fotos[0]) ? null : r.fotos[0]),
    },
  });
  const pedir = groupJid => plugin.run({ args: ['Monica'], groupJid, reply: async c => { if (c.image) enviadas.push(c.image); return { key: { id: 'x' } }; } });
  await Promise.all([pedir('a@g.us'), pedir('a@g.us')]);
  for (let i = 0; i < 4; i++) await pedir('a@g.us');
  assert.equal(enviadas.length, 36);
  assert.equal(new Set(enviadas).size, 36);
  assert.ok(pedidas.some(q => q !== 'Monica'), 'al agotarse busca algo parecido');
  // Otro chat empieza de cero y lo enviado se guarda en disco
  enviadas.length = 0;
  await pedir('b@g.us');
  assert.ok(enviadas[0].endsWith('/Monica-0.jpg'));
  const guardado = JSON.parse(readFileSync(join(require('../lib/datos').DATA_DIR, 'pinVistos.json')));
  assert.equal(guardado['pin|a@g.us'].length, 36);
});

test('pinvideo elige cada vez uno distinto y repite solo cuando no queda ninguno', async () => {
  const { elegir, marcar } = require('../lib/pin-vistos');
  const videos = ['1', '2', '3'].map(id => ({ id }));
  const clavesDe = v => [v.id], salieron = [];
  const pedir = async () => {
    const r = await elegir({ chat: 'v', query: 'Monica', cuantos: 1, buscar: async () => videos, clavesDe });
    marcar('v', clavesDe(r.resultados[0]));
    salieron.push(r.resultados[0].id);
    return r.repetidos;
  };
  for (let i = 0; i < 3; i++) assert.equal(await pedir(), false);
  assert.equal(new Set(salieron).size, 3);
  assert.equal(await pedir(), true);
  assert.equal(salieron[3], salieron[0], 'vuelve el más antiguo');
});

test('la búsqueda ignora las fotos de perfil y junta los tamaños de una misma imagen', async () => {
  const cdn = 'https://i.pinimg.com', pin = n => ({ id: `e1_${n}`, profile_user: `${cdn}/140x140_RS/aa/p${n}.jpg`, hd: `${cdn}/originals/bb/${n}.png`, mini: `${cdn}/236x/bb/${n}.jpg` });
  const { buscar, clavesDe } = cargar('../lib/pinterest', { './http-publico': {}, './stellarwa': { consultar: async () => ({ json: { data: [pin(1), pin(2), pin(3)] } }) } });
  const r = await buscar('Monica', 2);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), [1, 2].map(n => ({ fotos: [pin(n).hd, pin(n).mini] })));
  assert.deepEqual([...clavesDe(r[0])], ['/bb/1']);
});
