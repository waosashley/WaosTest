const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readdir, rmdir, stat } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { proto } = require('@whiskeysockets/baileys');
const { partesComando, permiteComando, colaPorChat } = require('../lib/ruta-comandos');

test('procesa todos los mensajes del lote, mantiene el orden por chat y aísla los fallos', async () => {
  const procesamiento = [];
  const errores = [];
  const { promise, resolve } = Promise.withResolvers();
  const correr = colaPorChat(async ({ message }) => {
    procesamiento.push(message);
    if (message === 'uno') await promise;
    if (message === 'dos') throw new Error('dos');
  }, e => errores.push(e.message));
  const msg = (remoteJid, message) => ({ key: { remoteJid }, message });

  await correr({ type: 'append', messages: [msg('a', 'histórico')] });
  const lote = correr({ type: 'notify', messages: [msg('a', 'uno'), msg('a', 'dos'), msg('b', 'otro'), {}] });
  const siguiente = correr({ type: 'notify', messages: [msg('a', 'tres')] });
  await new Promise(setImmediate);
  assert.deepEqual(procesamiento, ['uno', 'otro']);
  resolve();
  await Promise.all([lote, siguiente]);
  assert.deepEqual(procesamiento, ['uno', 'otro', 'dos', 'tres']);
  assert.deepEqual(errores, ['dos']);
});

test('reconoce prefijos Unicode y no interpreta identificadores ajenos como comandos', () => {
  assert.deepEqual(partesComando('🎮Grupo  abrir', '🎮'), { command: 'grupo', args: ['abrir'] });
  assert.deepEqual(partesComando('!menu', '!'), { command: 'menu', args: [] });
  assert.equal(partesComando('volver', '!'), null);
});

test('distingue delegación del subbot, admins y comandos privados de dueña', () => {
  assert.equal(permiteComando({}, { subbot: true }), false);
  assert.equal(permiteComando({}, { subbot: true, isAdmin: true }), true);
  assert.equal(permiteComando({ subbotPublic: true }, { subbot: true }), true);
  assert.equal(permiteComando({ subbotPublic: true }, {}), false);
  assert.equal(permiteComando({ privado: true, public: true }, { subbot: true, isAdmin: true }), false);
  assert.equal(permiteComando({ privado: true }, { privadoPrincipal: true, isOwner: true }), true);
});

test('el laboratorio lista fichas sin habilitar el Arcade experimental y envía los tres formatos', async t => {
  const tmp = await mkdtemp(join(tmpdir(), 'test-fichas-'));
  t.after(() => rmdir(tmp));
  const prefijo = '🎮';
  const rutaUtils = require.resolve('../lib/utils');
  require.cache[rutaUtils] = { exports: {
    TMP_DIR: tmp,
    aPrefijo: texto => texto.replace(/(^|[\s(])!(?=\S)/g, (_, pre) => pre + prefijo),
  } };
  t.after(() => delete require.cache[rutaUtils]);
  const laboratorio = require('../plugins/test');
  const textos = [];
  const mensajes = [];
  const groupJid = '120363000000000001@g.us';
  const sock = {
    async waUploadToServer(path, { mediaType }) {
      assert.ok((await stat(path)).size > 0);
      return { mediaUrl: `https://example.test/${mediaType}`, directPath: `/${mediaType}` };
    },
    async relayMessage(jid, mensaje, opts) {
      assert.equal(jid, groupJid);
      assert.equal(opts.additionalNodes[0].tag, 'biz');
      mensajes.push(proto.Message.decode(proto.Message.encode(mensaje).finish()).interactiveMessage);
    },
  };
  const run = async id => {
    const { command, args } = partesComando(id, prefijo);
    assert.equal(command, laboratorio.name);
    await laboratorio.run({ args, sock, groupJid, reply: ({ text }) => textos.push(text) });
  };
  await run('🎮test');
  await run('🎮test arcade piano');
  await run('🎮test fichas');
  assert.match(textos[0], /🎮test fichas/);
  assert.match(textos[1], /Experimento no encontrado/);
  assert.equal(textos.length, 2);
  assert.equal(mensajes.length, 3);
  const [imagen, video, carrusel] = mensajes;
  assert.equal(imagen.header.imageMessage.directPath, '/image');
  assert.equal(video.header.videoMessage.directPath, '/video');
  assert.equal(video.header.videoMessage.seconds, 3);
  const [fija, animada] = carrusel.carouselMessage.cards;
  assert.equal(fija.header.imageMessage.directPath, '/image');
  assert.equal(animada.header.videoMessage.directPath, '/video');
  const botones = animada.nativeFlowMessage.buttons;
  assert.equal(botones[0].name, 'cta_copy');
  assert.equal(botones[1].name, 'quick_reply');
  await run(JSON.parse(botones[1].buttonParamsJson).id);
  assert.match(textos[2], /La acción llegó al bot/);
  assert.deepEqual(await readdir(tmp), []);
});
