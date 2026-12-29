require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const crypto = require('crypto');
const { getMediaKeys } = require('@whiskeysockets/baileys');
const { aPdf, nombreArchivo, run, checkAnswer } = require('../plugins/topdf');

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

test('!topdf multi junta las imágenes citadas en el orden de sus números', async t => {
  t.mock.method(console, 'error', () => {});
  const archivos = new Map();
  t.mock.method(globalThis, 'fetch', async url => new Response(archivos.get(String(url)) || null, { status: archivos.has(String(url)) ? 200 : 404 }));
  const foto = async color => {
    const jpg = await sharp({ create: { width: 100, height: 100, channels: 3, background: color } }).jpeg().toBuffer();
    const mediaKey = crypto.randomBytes(32), k = await getMediaKeys(mediaKey, 'image');
    const c = crypto.createCipheriv('aes-256-cbc', k.cipherKey, k.iv), enc = Buffer.concat([c.update(jpg), c.final()]);
    const directPath = `/${crypto.randomUUID()}`;
    archivos.set(`https://mmg.whatsapp.net${directPath}`, Buffer.concat([enc, crypto.createHmac('sha256', k.macKey).update(k.iv).update(enc).digest().subarray(0, 10)]));
    return { imageMessage: { mediaKey, directPath, mimetype: 'image/jpeg' } };
  };
  const dichos = [], reacciones = [], G = 'g@g.us';
  const sock = { sendMessage: async (_, m) => { (m.react ? reacciones : dichos).push(m); return { key: {} }; } };
  const cita = quotedMessage => ({ key: {}, message: { extendedTextMessage: { contextInfo: { quotedMessage } } } });
  const orden = (quien, texto, q) => run({ sock, msg: cita(q), groupJid: G, senderJid: quien, args: texto.split(' '), reply: m => sock.sendMessage(G, m) });
  const dice = (quien, texto, q) => checkAnswer(sock, G, quien, cita(q), texto);
  const [roja, verde, azul] = [await foto('#ff0000'), await foto('#00ff00'), await foto('#0000ff')];

  assert.equal(await dice('ana', '1', roja), false, 'sin sesión, los números no son de esto');
  await orden('ana', 'multi mis fotos');
  assert.match(dichos.pop().text, /mis fotos\.pdf/);
  assert.equal(await dice('ana', '5'), false, 'un número sin citar imagen se deja pasar');
  assert.equal(await dice('eva', '1', roja), false, 'solo cuenta quien la abrió');
  await dice('ana', 'listo');
  assert.match(dichos.pop().text, /Aún no hay imágenes/);
  await dice('ana', '3', azul);
  await dice('ana', '1', azul);
  await dice('ana', '1', roja); // cambia la página
  assert.equal(reacciones.length, 3);
  await dice('ana', '99', roja);
  assert.match(dichos.pop().text, /del 1 al/);
  const lenta = dice('ana', '2', verde), rota = dice('ana', '4', { imageMessage: { mediaKey: crypto.randomBytes(32), directPath: '/no', mimetype: 'image/jpeg' } });
  await dice('ana', 'Listo'); // sin esperar a que bajen
  await Promise.all([lenta, rota]);
  const doc = dichos.find(d => d.document);
  assert.equal(doc.fileName, 'mis fotos.pdf');
  assert.ok(dichos.some(d => /No pude leer: 4/.test(d.text)));
  const colores = JSON.parse(execFileSync('python3', ['-c', `
import sys,json,pymupdf
d=pymupdf.open(stream=sys.stdin.buffer.read(),filetype='pdf')
print(json.dumps([d.is_repaired]+[[round(c/255) for c in p.get_pixmap().pixel(50,50)] for p in d]))`], { input: doc.document }));
  assert.deepEqual(colores, [false, [1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  assert.equal(await dice('ana', '1', roja), false, 'al terminar se cierra');

  dichos.length = 0;
  await orden('ana', 'multi otra');
  await orden('ana', '1', roja); // también con el comando delante
  await orden('ana', 'cancelar');
  assert.match(dichos.pop().text, /cancelado/);
  await orden('ana', 'suelta', roja);
  assert.equal(dichos.pop().fileName, 'suelta.pdf');
});
