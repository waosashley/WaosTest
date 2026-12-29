const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');
const sharp = require('sharp');
const { generarPdf } = require('../lib/manga');

const PYTHON = process.env.PI_PYTHON || 'python3';
const skip = spawnSync(PYTHON, ['-c', 'import pymupdf, numpy, PIL']).status !== 0 && 'faltan pymupdf, numpy o Pillow';

// Tira blanca con viñetas de ruido; cada una es [desde, hasta]
async function tira(ancho, alto, vinetas) {
  const capas = await Promise.all(vinetas.map(async ([a, b]) => ({
    input: await sharp({ create: { width: ancho, height: b - a, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).png().toBuffer(),
    top: a, left: 0,
  })));
  return sharp({ create: { width: ancho, height: alto, channels: 3, background: '#fff' } }).composite(capas).jpeg().toBuffer();
}

async function crear(t, imagenes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-test-'));
  const servidor = http.createServer((req, res) => {
    const img = imagenes[Number(req.url.slice(1))];
    res.writeHead(img ? 200 : 404).end(img || 'no');
  });
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  t.after(() => { servidor.close(); servidor.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });
  const salida = path.join(dir, 'x.pdf');
  const info = await generarPdf(imagenes.map((_, i) => `http://127.0.0.1:${servidor.address().port}/${i}`), salida, 'Prueba');
  if (!fs.existsSync(salida)) return { info, paginas: null };
  // Tamaño en píxeles de la imagen de cada página
  const r = spawnSync(PYTHON, ['-c', `import pymupdf,json,sys
d=pymupdf.open(sys.argv[1])
print(json.dumps([[d.extract_image(p.get_images()[0][0])[k] for k in ("width","height")] for p in d]))`, salida], { encoding: 'utf8' });
  return { info, paginas: JSON.parse(r.stdout) };
}

test('una tira larga se corta por los huecos sin perder ancho ni alto', { skip }, async t => {
  const vinetas = [];
  for (let y = 50; y + 900 < 10000; y += 1000) vinetas.push([y, y + 900]);
  const { info, paginas } = await crear(t, [await tira(720, 10000, vinetas)]);
  assert.equal(info.errores, 0);
  assert.equal(info.pages, paginas.length);
  assert.ok(paginas.length > 4);
  let y = 0;
  for (const [ancho, alto] of paginas) {
    assert.equal(ancho, 720);
    assert.ok(alto <= 720 * 3);
    y += alto;
    assert.ok(!vinetas.some(([a, b]) => y > a && y < b), `corta una viñeta en ${y}`);
  }
  assert.equal(y, 10000);
});

test('una viñeta partida entre dos imágenes queda entera en una página', { skip }, async t => {
  const { paginas } = await crear(t, [await tira(720, 1500, [[50, 600], [1200, 1500]]), await tira(720, 1500, [[0, 500], [900, 1400]])]);
  let y = 0;
  for (const [, alto] of paginas) { y += alto; assert.ok(y <= 1200 || y >= 2000, `corta en ${y}`); }
  assert.equal(y, 3000);
});

test('un manhwa ya troceado en imágenes cortas se vuelve a unir', { skip }, async t => {
  const vinetas = [[100, 1000], [1050, 2250], [2300, 3400], [3450, 4700]];
  // Columnas de colores: en un dibujo de verdad, una fila se parece a la siguiente
  const colores = await sharp(Buffer.from(Array.from({ length: 48 }, (_, i) => (i * 97) % 256)), { raw: { width: 16, height: 1, channels: 3 } }).png().toBuffer();
  const entera = await sharp({ create: { width: 800, height: 4800, channels: 3, background: '#fff' } }).composite(await Promise.all(vinetas.map(async ([a, b]) => ({
    input: await sharp(colores).resize({ width: 800, height: b - a, fit: 'fill' }).png().toBuffer(), top: a, left: 0,
  })))).png().toBuffer();
  const trozos = await Promise.all([0, 1, 2, 3].map(i => sharp(entera).extract({ left: 0, top: i * 1200, width: 800, height: 1200 }).png().toBuffer()));
  const { paginas } = await crear(t, trozos);
  let y = 0;
  for (const [, alto] of paginas) { y += alto; assert.ok(!vinetas.some(([a, b]) => y > a && y < b), `corta una viñeta en ${y}`); }
  assert.equal(y, 4800);
});

test('en un manga cada imagen es una página, y las que fallan se cuentan', { skip }, async t => {
  const pagina = await tira(800, 1200, [[20, 1180]]);
  const { info, paginas } = await crear(t, [pagina, null, pagina]);
  assert.deepEqual(info, { pages: 2, errores: 1 });
  assert.deepEqual(paginas, [[800, 1200], [800, 1200]]);
});

test('si no carga ninguna imagen no hay PDF', { skip }, async t => {
  const { info, paginas } = await crear(t, [null, null]);
  assert.deepEqual(info, { pages: 0, errores: 2 });
  assert.equal(paginas, null);
});
