require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { gzipSync } = require('node:zlib');
const AdmZip = require('adm-zip');
const sharp = require('sharp');
const { lottieAWebp, abrir } = require('../lib/lottie');
const lottie = require('../plugins/lottie');

const fijo = k => ({ a: 0, k });
const duracion = m => m.delay.reduce((a, b) => a + b, 0);
const lineal = { i: { x: [1], y: [1] }, o: { x: [0], y: [0] } };
const circulo = extra => ({
  v: '5.7.4', fr: 60, ip: 0, op: 60, w: 512, h: 256, assets: [],
  layers: [{
    ty: 4, ind: 1, ip: 0, op: 60, st: 0,
    ks: { o: fijo(100), r: fijo(0), a: fijo([0, 0]), s: fijo([100, 100]), p: { a: 1, k: [{ t: 0, s: [80, 128], ...lineal }, { t: 60, s: [430, 128] }] } },
    shapes: [{ ty: 'gr', it: [{ ty: 'el', p: fijo([0, 0]), s: fijo([120, 120]) }, { ty: 'fl', c: fijo([1, 0, 0, 1]), o: fijo(100) },
      { ty: 'tr', p: fijo([0, 0]), a: fijo([0, 0]), s: fijo([100, 100]), r: fijo(0), o: fijo(100) }] }],
  }], ...extra,
});

test('convierte .json, .tgs y .lottie en un WebP animado y transparente a 30 fps', async () => {
  const json = Buffer.from(JSON.stringify(circulo()));
  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify({ version: '1.0', animations: [{ id: 'a' }] })));
  zip.addFile('animations/a.json', json);
  for (const [tipo, archivo] of [['json', json], ['tgs', gzipSync(json)], ['lottie', zip.toBuffer()]]) {
    const webp = await lottieAWebp(archivo);
    const m = await sharp(webp, { animated: true }).metadata();
    assert.deepEqual([m.format, m.width, m.pageHeight, m.pages, m.hasAlpha], ['webp', 512, 512, 30, true], tipo);
    assert.equal(duracion(m), 1000, `${tipo}: dura lo mismo que el original`);
    const pixel = async (page, left) => [...await sharp(webp, { page }).extract({ left, top: 256, width: 1, height: 1 }).ensureAlpha().raw().toBuffer()];
    const [inicio, fin] = [await pixel(0, 80), await pixel(29, 80)];
    assert.ok(inicio[0] > 200 && inicio[1] < 60 && inicio[3] > 200, `${tipo}: rojo al empezar`);
    assert.ok(fin[3] < 30, `${tipo}: transparente al terminar`);
  }
});

test('rechaza lo que no es Lottie con un mensaje claro', async () => {
  for (const malo of ['hola', '{}', '[]', 'null', '{"layers":[],"ip":0,"op":0,"fr":60}']) assert.throws(() => abrir(Buffer.from(malo)), /no es una animación/, malo);
  const zip = new AdmZip();
  zip.addFile('otro.txt', Buffer.from('x'));
  assert.throws(() => abrir(zip.toBuffer()), /no es una animación/);
  assert.throws(() => abrir(gzipSync(Buffer.alloc(31 * 1024 * 1024))), /dañado/);
  await assert.rejects(lottieAWebp(Buffer.from(JSON.stringify(circulo({ layers: [] })))), /blanco|abrir/);
});

test('!lottie explica su uso y descarta otros documentos y enlaces internos', async () => {
  const usar = async (args, documentMessage) => {
    let r;
    const message = { extendedTextMessage: { text: '!lottie', contextInfo: documentMessage ? { quotedMessage: { documentMessage } } : undefined } };
    await lottie.run({ args, msg: { message }, reply: m => { r = m.text; } });
    return r;
  };
  assert.match(await usar([]), /Responde con/);
  assert.match(await usar(['http://127.0.0.1/a.json']), /Responde con/);
  assert.match(await usar([], { fileName: 'foto.pdf' }), /no es/);
  assert.match(await usar([], { fileName: 'a.json', fileLength: 6 * 1024 * 1024 }), /muy grande/);
});

test('!test tsearch entrega el .tgs a 512 px y recurre al conversor ligero si no cabe', async t => {
  const { preparar } = require('../lib/experimentos/tsearch');
  const tgs = gzipSync(JSON.stringify(circulo()));
  const original = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, o) => (String(url).startsWith('https://api.fstik.app') ? Promise.resolve({ ok: true, body: [tgs] }) : original(url, o)));
  t.mock.method(console, 'warn', () => {});
  const signal = new AbortController().signal;
  const sticker = { url: 'https://api.fstik.app/a', emoji: '🐱' };
  const ancho = async s => (await sharp(s.buffer, { animated: true }).metadata()).width;
  const bueno = await preparar(sticker, signal, 20);
  assert.deepEqual([bueno.listo, bueno.isAnimated, bueno.emojis, await ancho(bueno)], [true, true, ['🐱'], 512]);
  await assert.rejects(lottieAWebp(tgs, { maxBytes: 100 }), /demasiado compleja/);
  const ligero = await preparar(sticker, signal, 20, 100);
  assert.equal(duracion(await sharp(ligero.buffer, { animated: true }).metadata()), 1000);
  assert.deepEqual([!!ligero.listo, ligero.isAnimated, await ancho(ligero)], [false, true, 256]);
});
