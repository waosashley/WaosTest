require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { proto } = require('@whiskeysockets/baileys');
const { partesComando } = require('../lib/ruta-comandos');

function cargar(prefijo = '!') {
  const module = { exports: {} };
  const avisos = [];
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/menu'), 'utf8'), {
    module, console: { error: (...args) => avisos.push(args) },
    require(id) {
      if (id === '../lib/utils') return {
        getPrefix: () => prefijo,
        getBotName: () => 'Bot de prueba',
        aPrefijo: texto => texto.replace(/(^|[\s(])!(?=\S)/g, (_, pre) => pre + prefijo),
        esPrincipalReal: jid => jid === 'dueña',
      };
      return [];
    },
  });
  return { menu: module.exports, avisos };
}

test('navega por el menú nativo sin ejecutar el comando seleccionado', async () => {
  const prefijo = '🎮';
  const { menu } = cargar(prefijo);
  const jid = 'grupo@g.us';
  let tarjeta;
  const sock = { async relayMessage(destino, message, { additionalNodes }) {
    assert.equal(destino, jid);
    assert.equal(additionalNodes[0].content[0].attrs.type, 'native_flow');
    const salida = proto.Message.decode(proto.Message.encode(message).finish()).interactiveMessage;
    const [boton] = salida.nativeFlowMessage.buttons;
    assert.equal(boton.name, 'single_select');
    const { sections } = JSON.parse(boton.buttonParamsJson);
    assert.ok(sections.every(s => s.rows.length <= 10));
    tarjeta = { salida, filas: sections.flatMap(s => s.rows) };
  } };
  const navegar = async (id = `${prefijo}menu`) => {
    const { command, args } = partesComando(id, prefijo);
    assert.equal(command, 'menu');
    await menu.run({ args, sock, groupJid: jid, reply: () => assert.fail('No esperaba texto') });
    return tarjeta;
  };
  let { salida, filas } = await navegar();
  assert.equal(salida.header.title, 'Bot de prueba');
  assert.match(salida.footer.text, /🎮menu texto/);
  assert.equal(filas.filter(f => f.description.endsWith(' comandos')).length, menu.categorias.length);
  assert.ok(!filas.some(f => f.id.includes('founder')));
  const moderacion = filas.find(f => f.id === `${prefijo}menu moderacion`);
  ({ filas } = await navegar(moderacion.id));
  assert.ok(filas[0].title.startsWith(`${prefijo}kick`));
  ({ salida, filas } = await navegar(filas[0].id));
  assert.match(salida.body.text, /Saca a alguien/);
  assert.equal(filas[0].id, moderacion.id);
  assert.equal(filas[1].id, `${prefijo}menu`);
  ({ filas } = await navegar(`${prefijo}menu multimedia`));
  const tsearch = filas.find(f => f.title === `${prefijo}tsearch`);
  ({ salida } = await navegar(tsearch.id));
  assert.match(salida.body.text, /🎮tsearch <texto>/);
  assert.match(salida.body.text, /\*🎮tsearch\*/);
  assert.doesNotMatch(salida.body.text, /[!/]+tsearch/);
});

test('conserva los parámetros, la ayuda de dueña y el respaldo en texto', async () => {
  const { menu, avisos } = cargar();
  const textos = [];
  const sock = { async relayMessage() { throw new Error('No disponible'); } };
  const ejecutar = (args, senderJid) => menu.run({ args, sock, senderJid, groupJid: 'grupo@g.us', reply: msg => textos.push(msg.text) });
  await ejecutar(['params']);
  await ejecutar(['founder'], 'dueña');
  await ejecutar(['founder'], 'invitado');
  await ejecutar(['stickers', 'texto']);
  assert.match(textos[0], /Comandos con parámetros/);
  assert.match(textos[1], /Comandos principales/);
  assert.match(textos[2], /LISTA DE COMANDOS/);
  assert.doesNotMatch(textos[2], /!update/);
  assert.match(textos[3], /!bansticker/);
  assert.equal(avisos.length, 1);
});

test('tsearch pagina el menú y abre el detalle de Telegram al tocar un pack', async () => {
  const prefijo = '🎮';
  const { menu } = cargar(prefijo);
  const module = { exports: {} };
  const llamadas = [];
  const respuestas = [];
  const enviados = [];
  const sharp = require('sharp');
  const { normalizeText, squashText } = require('../lib/utils');
  const { PALABRAS_PROHIBIDAS } = require('../lib/stellarwa');
  const buffer = await sharp({ create: { width: 2, height: 2, channels: 4, background: 'red' } }).webp().toBuffer();
  const links = Array.from({ length: 61 }, (_, i) => ({ url: `https://api.fstik.app/sticker${i}`, status: 200 }));
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/tsearch'), 'utf8'), {
    module, AbortController, console,
    require(id) {
      if (id === './menu') return menu;
      if (id === '../lib/utils') return {
        getPrefix: () => prefijo, normalizeText, squashText,
        esPrincipalReal: (...jids) => jids.includes('principal'),
      };
      if (id === '../lib/telegram-sticker') return { prepararSticker: async s => {
        assert.ok(links.includes(s));
        return { buffer, isAnimated: false };
      } };
      if (id === '../lib/stickerpack') return {
        ...require(id),
        enviarPack: async (sock, jid, pack) => enviados.push({ jid, pack }),
      };
      if (id === '../lib/stellarwa') return {
        PALABRAS_PROHIBIDAS,
        async consultar(ruta, params) {
          llamadas.push({ ruta, ...params });
          if (ruta === '/telegram/search') {
            const results = Array.from({ length: 32 }, (_, i) => ({
              title: `Gatos ${i}`, addUrl: `https://t.me/addstickers/Gatos_${i}`, stickerCount: 3,
            }));
            return { json: { result: { results: [...results, { ...results[0] }, { title: 'Extra', tags: ['H3ntai'], addUrl: 'https://t.me/addstickers/Extra' }] } } };
          }
          if (params.url.endsWith('/Extra')) return { json: { result: { pack: { title: 'Extra', isNsfw: true }, links } } };
          return { json: { result: { pack: { title: 'Gatos 30' }, links } } };
        },
      };
      return require(id);
    },
  });
  const plugin = module.exports;
  const jid = 'grupo@g.us';
  let filas;
  const sock = { async relayMessage(destino, message) {
    assert.equal(destino, jid);
    const [boton] = message.interactiveMessage.nativeFlowMessage.buttons;
    assert.equal(boton.name, 'single_select');
    const { sections } = JSON.parse(boton.buttonParamsJson);
    assert.ok(sections.every(s => s.rows.length <= 10));
    filas = sections.flatMap(s => s.rows);
  } };
  async function ejecutar(texto, permisos = {}) {
    const { command, args } = partesComando(texto, prefijo);
    assert.equal(command, plugin.name);
    await plugin.run({ args, sock, groupJid: jid, reply: m => respuestas.push(m), ...permisos });
  }
  await ejecutar(`${prefijo}tsearch`);
  assert.equal(respuestas.shift().text, `Uso: *${prefijo}tsearch <texto>*`);
  await ejecutar(`${prefijo}tsearch gatos domésticos`);
  assert.equal(filas.length, 31);
  assert.equal(filas.at(-1).id, `${prefijo}tsearch gatos domésticos |pag 2`);
  await ejecutar(filas.at(-1).id);
  assert.deepEqual(filas.map(f => f.title), ['Gatos 30', 'Gatos 31']);
  await ejecutar(filas[0].id);
  assert.deepEqual(llamadas, [
    { ruta: '/telegram/search', query: 'gatos domésticos', limit: 100 },
    { ruta: '/telegram/detail', url: 'https://t.me/addstickers/Gatos_30' },
  ]);
  assert.match(respuestas[0].text, /Preparando el pack/);
  assert.match(respuestas[1].text, /dividí el pack en 2 paquetes/);
  assert.deepEqual(enviados.map(x => x.jid), [jid, jid]);
  assert.deepEqual(enviados.map(x => x.pack.stickers.length), [58, 3]);
  assert.deepEqual(enviados.map(x => x.pack.nombre), ['Gatos 30 1/2', 'Gatos 30 2/2']);
  assert.equal(partesComando('/tsearch gatos', prefijo), null);
  assert.equal(partesComando('!tsearch gatos', prefijo), null);
  assert.deepEqual(partesComando('/tsearch gatos', '/'), { command: 'tsearch', args: ['gatos'] });

  const otraOwner = { senderJid: 'otra', isOwner: true };
  await ejecutar(`${prefijo}tsearch p.0.r.n.o`, otraOwner);
  assert.equal(llamadas.length, 2);
  const aviso = respuestas.at(-1).text;
  assert.equal(aviso, '❌ No puedo mostrar ese contenido.');

  const principal = { senderJid: 'cualquiera', senderPn: 'principal' };
  await ejecutar(`${prefijo}tsearch p.0.r.n.o`, principal);
  assert.equal(llamadas.at(-1).query, 'p.0.r.n.o');
  const antes = llamadas.length;
  await ejecutar(`${prefijo}tsearch csam`, principal);
  assert.equal(llamadas.length, antes);
  assert.equal(respuestas.at(-1).text, aviso);
  await ejecutar(`${prefijo}tsearch gatos domésticos |pag 2`, principal);
  assert.deepEqual(filas.map(f => f.title), ['Gatos 30', 'Gatos 31', 'Extra']);
  const extra = filas.at(-1).id;
  await ejecutar(extra, otraOwner);
  assert.equal(respuestas.at(-1).text, aviso);
  assert.equal(enviados.length, 2);
  await ejecutar(`${prefijo}tsearch https://t.me/addstickers/Extra`, principal);
  assert.equal(enviados.at(-1).pack.nombre, 'Extra 2/2');
  await ejecutar(`${prefijo}tsearch gatos domésticos |pag 2`, otraOwner);
  assert.deepEqual(filas.map(f => f.title), ['Gatos 30', 'Gatos 31']);
});

test('bannedstickers divide los stickers en su destino y conserva el audio y el orden', async () => {
  const module = { exports: {} };
  const enviados = [];
  const avisos = [];
  const hashes = Array.from({ length: 121 }, (_, i) => `sticker${i}`);
  const buffer = await require('sharp')({ create: { width: 2, height: 2, channels: 4, background: 'red' } }).webp().toBuffer();
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/bannedstickers'), 'utf8'), {
    module, console,
    require(id) {
      if (id === '../lib/utils') return { isBotOwner: () => true, STICKERS_DIR: 'stickers', getBotName: () => 'Bot' };
      if (id === '../lib/stickerbans') return { listarGlobales: () => hashes };
      if (id === '../lib/audiosticker') return { esWebpAnimado: () => false, leerAudioSticker: ogg => ({ ogg }) };
      if (id === 'fs') return { existsSync: () => true, readFileSync: () => buffer };
      if (id === './menu') return {};
      if (id === '../lib/stickerpack') return {
        ...require(id),
        enviarPack: async (sock, jid, pack) => enviados.push({ jid, pack }),
      };
      return require(id);
    },
  });
  await module.exports.run({
    senderJid: 'admin@s.whatsapp.net', groupJid: 'grupo@g.us', args: ['global'],
    sock: { async sendMessage(jid, msg) { avisos.push({ jid, text: msg.text }); } },
    reply: msg => avisos.push({ jid: 'grupo@g.us', text: msg.text }),
  });
  assert.match(avisos[0].text, /dividí en 3 paquetes/);
  assert.equal(avisos[0].jid, 'admin@s.whatsapp.net');
  assert.ok(enviados.every(x => x.jid === avisos[0].jid));
  assert.deepEqual(enviados.map(x => x.pack.nombre), ['Baneados globales 1/3', 'Baneados globales 2/3', 'Baneados globales 3/3']);
  assert.deepEqual(enviados.map(x => x.pack.stickers.length), [60, 58, 3]);
  assert.deepEqual(enviados.flatMap(x => Array.from(x.pack.stickers, s => s.audio)), hashes);
});

test('el recuadro del título cabe en una línea en el móvil', async () => {
  const { menu } = cargar();
  const textos = [];
  const sock = { async relayMessage(_, m) { textos.push(m.interactiveMessage.body.text); } };
  for (const args of [[], ...menu.categorias.map(c => [c.key])]) await menu.run({ args, sock, groupJid: 'g@g.us', reply: m => textos.push(m.text) });
  await menu.run({ args: ['texto'], sock, groupJid: 'g@g.us', reply: m => textos.push(m.text) });
  const bordes = textos.flatMap(t => t.split('\n')).filter(l => l.includes('═'));
  assert.ok(bordes.length >= 2 * menu.categorias.length);
  for (const b of bordes) assert.ok(b.length <= 18, b);
});
