require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { proto } = require('@whiskeysockets/baileys');
const manga = require('../plugins/buscarmanga');
const { partesComando } = require('../lib/ruta-comandos');

test('!buscarmanga enseña las portadas en un carrusel y «Elegir» abre los capítulos', async t => {
  t.mock.method(console, 'error', () => {});
  const webp = await sharp({ create: { width: 300, height: 450, channels: 3, background: '#e01010' } }).webp().toBuffer();
  const pedidas = [];
  const obra = i => ({ real_id: `obra-${i}`, the_real_name: `Obra ${i}`, _numero_cap: i, _tipo: 'manhwa', _imagen: `https://img.test/${i}.webp`, _erotico: i === 2 ? 'si' : 'no', notas: 9.31 });
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    url = String(url);
    if (url.startsWith('https://img.test/')) {
      pedidas.push(url);
      assert.equal(opts.headers.referer, 'https://manhwaweb.com/');
      return url.endsWith('/3.webp') ? new Response('no', { status: 403 }) : new Response(webp);
    }
    if (url.includes('/see/')) return Response.json({ the_real_name: 'Obra 1', chapters: [{ chapter: 1, link: '/leer/obra-1-1_01' }] });
    return Response.json({ data: url.includes('buscar=nada') ? [] : Array.from({ length: 12 }, (_, i) => obra(i + 1)) });
  });
  const textos = [], mensajes = [], G = 'g@g.us';
  const sock = {
    user: { id: '1@s.whatsapp.net' },
    waUploadToServer: async () => ({ mediaUrl: 'https://example.test/i', directPath: '/i' }),
    relayMessage: async (_, m) => mensajes.push(proto.Message.decode(proto.Message.encode(m).finish()).interactiveMessage),
  };
  const reply = async m => { textos.push(m.text); return { key: { id: 'x' } }; };
  const correr = texto => manga[0].run({ sock, groupJid: G, args: texto.split(' ').filter(Boolean), reply });

  await correr('');
  assert.match(textos.pop(), /Uso/);
  await correr('nada');
  assert.match(textos.pop(), /Sin resultados/);
  await correr('solo');
  let { cards } = mensajes[0].carouselMessage;
  assert.equal(cards.length, 10);
  assert.ok(cards.every(c => c.header.imageMessage.directPath === '/i' && c.header.imageMessage.width === 800 && c.nativeFlowMessage.buttons.length === 1));
  assert.match(cards[0].body.text, /Obra 1/);
  assert.match(mensajes[0].footer.text, /!buscarmanga solo \|pag 2/);
  assert.ok(!pedidas.includes('https://img.test/2.webp'), 'la portada de un título +18 no se usa');

  const { command, args } = partesComando(JSON.parse(cards[0].nativeFlowMessage.buttons[0].buttonParamsJson).id, '!');
  await manga.find(p => p.name === command).run({ sock, msg: {}, groupJid: G, senderJid: 'ana', args, reply });
  assert.match(textos.pop(), /Obra 1[\s\S]*Qué capítulo/);

  await correr('solo |pag 2');
  ({ cards } = mensajes[1].carouselMessage);
  assert.deepEqual(cards.map(c => c.body.text), ['*Obra 11*', '*Obra 12*']);
  assert.doesNotMatch(mensajes[1].footer.text, /pag/);

  sock.waUploadToServer = async () => { throw new Error('corte'); };
  await correr('solo');
  assert.equal(mensajes[2].nativeFlowMessage.buttons[0].name, 'single_select', 'sin carrusel, sale la lista');
});
