const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const { aPdf, nombreArchivo, run } = require('../plugins/topdf');

test('el nombre del PDF va sin .pdf y sin caracteres raros', () => {
  assert.equal(nombreArchivo('tarea de mate'), 'tarea de mate.pdf');
  assert.equal(nombreArchivo('Año 1.PDF'), 'Año 1.pdf');
  assert.equal(nombreArchivo('../a/b:c'), '.. a b c.pdf');
  assert.equal(nombreArchivo(''), 'imagen.pdf');
  assert.equal(nombreArchivo('.pdf'), 'imagen.pdf');
});

test('la imagen llena una página del PDF, derecha y con sus colores', async () => {
  // Roja, tumbada con EXIF: al abrirla se ve vertical
  const foto = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#e01010' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const transparente = await sharp({ create: { width: 90, height: 90, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
  const gris = await sharp({ create: { width: 60, height: 30, channels: 3, background: '#808080' } }).greyscale().png().toBuffer();
  const mirar = async img => JSON.parse(execFileSync('python3', ['-c', `
import sys,json,pymupdf
d=pymupdf.open(stream=sys.stdin.buffer.read(),filetype='pdf');p=d[0];m=p.get_pixmap()
print(json.dumps([len(d),d.is_repaired,round(p.rect.width),round(p.rect.height)]+[list(m.pixel(x,y)) for x,y in((2,2),(m.width-3,m.height-3))]))`], { input: await aPdf(img) }));
  const cerca = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 6);
  for (const [img, alto, color] of [[foto, 1190, [224, 16, 16]], [transparente, 595, [255, 255, 255]], [gris, 298, [128, 128, 128]]]) {
    const [paginas, reparado, w, h, p1, p2] = await mirar(img);
    assert.deepEqual([paginas, reparado, w, h], [1, false, 595, alto]);
    assert.ok(cerca(p1, color) && cerca(p2, color), `${p1} ${p2}`);
  }
});

test('sin imagen explica cómo se usa', async () => {
  const r = [];
  await run({ msg: { message: { conversation: '!topdf hola' } }, args: ['hola'], reply: async m => r.push(m.text) });
  assert.match(r[0], /responde a una imagen/);
});
