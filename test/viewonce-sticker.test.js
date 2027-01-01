require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../lib/verunavez');
const VO = require('../lib/viewonce-sticker');
const SA = require('../plugins/sa');
const sPlugin = require('../plugins/s');
const Stickermeta = require('../lib/stickermeta');

const fotoView = () => ({ viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('k'), mimetype: 'image/jpeg', viewOnce: true } } } });

// Metemos una foto de una sola vista en la caché (como si hubiera llegado por el chat)
test("!s prefiere la caché aunque el nodo citado tenga media 'roto'", async () => {
  // La foto llegó y vive en caché ('cit1'). Al citarla, el nodo interno trae viewOnce a nivel imagen,
  // así que getQuotedMedia también lo devuelve, pero sin URL válida: la descarga directa revienta.
  const citado = { stanzaId: 'cit1', participant: '9@lid', quotedMessage: { imageMessage: { mediaKey: Buffer.from('k'), mimetype: 'image/jpeg', viewOnce: true } } };
  const msg = { key: { id: 'cmd2', remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: '!s', contextInfo: citado } } };
  const enviados = [];
  const sock = { sendMessage: async (_j, c) => enviados.push(c) };
  const origMeta = Stickermeta.metadatosPorDefecto, origDesc = SA.descargar, origWebp = SA.visualAWebp, origExif = SA.reemplazarExifEnWebp;
  Stickermeta.metadatosPorDefecto = async () => ({ packname: 'P', author: 'A' });
  SA.descargar = async () => { throw new Error('No valid media URL or directPath present in message'); };
  SA.visualAWebp = async () => Buffer.from('RIFFxxxxWEBPwebp');
  SA.reemplazarExifEnWebp = w => w;
  try {
    await sPlugin.run({ sock, msg, groupJid: '1@g.us', senderJid: '2@lid', reply: async () => {} });
    assert.equal(enviados.length, 1, 'salio de la caché sin tocar la descarga rota');
  } finally {
    Stickermeta.metadatosPorDefecto = origMeta;
    SA.descargar = origDesc;
    SA.visualAWebp = origWebp;
    SA.reemplazarExifEnWebp = origExif;
  }
});

V.registrar(
  { key: { id: 'cit1', remoteJid: '1@g.us', participant: '9@lid' }, message: fotoView() },
  { descargar: async () => ({ tipo: 'image', mimetype: 'image/jpeg', buffer: Buffer.from('imagen') }) },
);

test('deCitado resuelve el media citado desde la caché', async () => {
  const r = await V.deCitado({ stanzaId: 'cit1', participant: '9@lid', quotedMessage: fotoView() });
  assert.equal(r.buffer.toString(), 'imagen');
  assert.equal(await V.deCitado({ stanzaId: 'nadie', quotedMessage: { conversation: 'hola' } }), null);
});

test('!sa viewonce on|off: lo cambian los admins y queda persistido', async () => {
  const dicho = [];
  const reply = async c => dicho.push(c.text);
  const base = { sock: {}, msg: { key: { remoteJid: '1@g.us' }, message: { conversation: '!sa viewonce' } }, groupJid: '1@g.us', senderJid: '2@lid', reply };
  assert.ok(VO.activo('1@g.us'), 'por defecto activado');

  await SA.run({ ...base, args: ['viewonce'], isAdmin: false });
  assert.match(dicho.at(-1), /Solo admins/);
  await SA.run({ ...base, args: ['viewonce'], isAdmin: true });
  assert.match(dicho.at(-1), /Uso:/);
  await SA.run({ ...base, args: ['viewonce', 'off'], isAdmin: true });
  assert.match(dicho.at(-1), /apagado/i);
  assert.equal(VO.activo('1@g.us'), false);
  await SA.run({ ...base, args: ['viewonce', 'on'], isAdmin: true });
  assert.match(dicho.at(-1), /activado/i);
  assert.equal(VO.activo('1@g.us'), true);
});

test('!s convierte un citado de una sola vista, y lo ignora si viewonce está apagado', async () => {
  const citado = { stanzaId: 'cit1', participant: '9@lid', quotedMessage: fotoView() };
  const msg = { key: { id: 'cmd', remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: '!s', contextInfo: citado } } };
  const enviados = [];
  const sock = { sendMessage: async (_jid, c) => enviados.push(c) };
  const dicho = [];
  const ctxBase = { sock, msg, groupJid: '1@g.us', senderJid: '2@lid', reply: async c => dicho.push(c.text) };

  const origMeta = Stickermeta.metadatosPorDefecto, origDesc = SA.descargar,
    origWebp = SA.visualAWebp, origExif = SA.reemplazarExifEnWebp;
  Stickermeta.metadatosPorDefecto = async () => ({ packname: 'P', author: 'A' });
  SA.descargar = async () => Buffer.from('del-nodo');
  SA.visualAWebp = async () => Buffer.from('RIFFxxxxWEBPwebp');
  SA.reemplazarExifEnWebp = w => w;
  try {
    await SA.run({ ...ctxBase, msg: { ...msg, message: { conversation: '!sa viewonce off' } }, args: ['viewonce', 'off'], isAdmin: true });
    await sPlugin.run({ ...ctxBase });
    assert.match(dicho.at(-1), /Uso:/, 'apagado: ignora el citado de una sola vista');
    assert.equal(enviados.length, 0);

    await SA.run({ ...ctxBase, msg: { ...msg, message: { conversation: '!sa viewonce on' } }, args: ['viewonce', 'on'], isAdmin: true });
    await sPlugin.run({ ...ctxBase });
    assert.equal(enviados.length, 1, 'activado: crea el sticker desde la caché');
    assert.ok(Buffer.isBuffer(enviados[0].sticker));
  } finally {
    Stickermeta.metadatosPorDefecto = origMeta;
    SA.descargar = origDesc;
    SA.visualAWebp = origWebp;
    SA.reemplazarExifEnWebp = origExif;
  }
});

// ---- Adaptación de la familia sticker/imagen a los citados view-once ----
const hdPlugin = require('../plugins/hd');
const borrosoPlugin = require('../plugins/borroso');
const Sharp = require('sharp');

const pngPequeno = async color => Sharp({ create: { width: 100, height: 80, channels: 3, background: color } }).png().toBuffer();

const msgQueCita = (id, quoted) => ({ key: { id: `c-${id}`, remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: '!', contextInfo: { stanzaId: id, participant: '9@lid', quotedMessage: quoted } } } });

test('!hd mejora una imagen view-once citada saliendo de la caché', async () => {
  const png = await pngPequeno('#3040f0');
  V.registrar(
    { key: { id: 'hd1', remoteJid: '1@g.us', participant: '9@lid' }, message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('h'), mimetype: 'image/png', viewOnce: true } } } } },
    { descargar: async () => ({ tipo: 'image', mimetype: 'image/png', buffer: png }) },
  );
  // Nodo citado podrido: sin URL, tal como llega citado. Si se intentara descargar directo, revienta.
  const msg = msgQueCita('hd1', { imageMessage: { mediaKey: Buffer.from('h'), mimetype: 'image/png', viewOnce: true } });
  const dichos = [];
  await hdPlugin.run({ msg, groupJid: '1@g.us', senderJid: '2@lid', reply: async c => dichos.push(c) });
  const r = dichos[0];
  assert.ok(Buffer.isBuffer(r.image), 'mandó imagen');
  assert.match(r.caption, /mejorada/);
});

test('!hd respeta el interruptor !sa viewonce off', async () => {
  VO.setActivo('1@g.us', false);
  const msg = msgQueCita('hd1', { imageMessage: { mediaKey: Buffer.from('h'), mimetype: 'image/png', viewOnce: true } });
  const dicho = [];
  await hdPlugin.run({ msg, groupJid: '1@g.us', senderJid: '2@lid', reply: async c => dicho.push(c.text) });
  assert.match(dicho[0], /Uso:/);
  VO.setActivo('1@g.us', true);
});

test("!borroso difumina un view-once citado (imagen), ví́a caché", async () => {
  const msg = msgQueCita('hd1', { imageMessage: { mediaKey: Buffer.from('h'), mimetype: 'image/png', viewOnce: true } });
  VO.setActivo('1@g.us', true); // aislado del test anterior
  const enviados = [];
  const sock = { sendMessage: async (_j, c) => enviados.push(c) };
  await borrosoPlugin.run({ sock, msg, groupJid: '1@g.us', senderJid: '2@lid', senderPn: null, args: ['3'], reply: async () => {} });
  assert.ok(Buffer.isBuffer(enviados[0]?.image));
});
