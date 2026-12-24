const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { Readable } = require('node:stream');
const vm = require('node:vm');
const sharp = require('sharp');
const { proto } = require('@whiskeysockets/baileys');

function cargar(archivo, requireLocal, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(require.resolve(archivo), 'utf8'), {
    module, require: id => requireLocal[id] ?? require(id),
    Buffer, AbortSignal, URL, URLSearchParams, ...globals,
  });
  return module.exports;
}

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

test('pin envía un solo carrusel, omite duplicados y sigue si una imagen falla', async () => {
  const jpeg = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const cdn = 'https://i.pinimg.com';
  const a = `${cdn}/736x/a.jpg`;
  const b = `${cdn}/736x/b.jpg`;
  const c = `${cdn}/736x/c.webp`;
  const descargadas = [];
  const respuestas = [];
  const publicados = [];
  const plugin = cargar('../plugins/pin', {
    '../lib/stellarwa': {
      esInapropiado: query => query === 'bloqueada',
      async consultar(ruta, { query }, { method }) {
        assert.equal(ruta, '/search/pinterest');
        assert.equal(query, 'flores azules');
        assert.equal(method, 'POST');
        return { json: { data: { results: [
          { link: 'https://www.pinterest.com/pin/123/', images: [a, `${cdn}/originals/a.jpg`] },
          { image: b }, { image: c }, { image: 'https://otra.test/foto.jpg' },
        ] } } };
      },
    },
    '../lib/utils': { aPrefijo: texto => texto },
    '../lib/http-publico': {
      limitarFlujo: require('../lib/http-publico').limitarFlujo,
      async abrirHttp(url) {
        descargadas.push(url);
        if (url === b) throw new Error('Sin imagen');
        return { res: Object.assign(Readable.from([jpeg]), { statusCode: 200, headers: {} }) };
      },
    },
  });
  const ctx = {
    groupJid: 'grupo@g.us',
    reply: contenido => respuestas.push(contenido.text),
    sock: {
      waUploadToServer: async () => ({ mediaUrl: 'https://example.test/imagen', directPath: '/imagen' }),
      relayMessage: async (jid, mensaje, opts) => {
        assert.equal(jid, 'grupo@g.us');
        assert.equal(opts.additionalNodes[0].tag, 'biz');
        publicados.push(proto.Message.decode(proto.Message.encode(mensaje).finish()));
      },
    },
  };
  await plugin.run({ ...ctx, args: [] });
  assert.match(respuestas.pop(), /!pin/);
  await plugin.run({ ...ctx, args: ['bloqueada'] });
  assert.deepEqual(descargadas, []);
  await plugin.run({ ...ctx, args: ['flores', 'azules'] });
  assert.deepEqual(respuestas, []);
  assert.deepEqual(descargadas, [a, b, c]);
  assert.equal(publicados.length, 1);
  const { cards } = publicados[0].interactiveMessage.carouselMessage;
  assert.equal(cards.length, 2);
  assert.deepEqual(cards.map(card => card.header.imageMessage.directPath), ['/imagen', '/imagen']);
  assert.deepEqual(cards.map(card => JSON.parse(card.nativeFlowMessage.buttons[0].buttonParamsJson).url), [a, c]);
});
