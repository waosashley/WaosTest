const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { proto } = require('@whiskeysockets/baileys');
const { partesComando } = require('../lib/ruta-comandos');

test('el diagnóstico de tamaño solo genera tarjetas acotadas para owners', async () => {
  const module = { exports: {} };
  const generados = [];
  const avisos = [];
  const juegos = { GAMES: {}, PACKS: {}, ALIASES: {} };
  const utils = { getPrefix: () => '!', isBotOwner: jid => jid === 'dueña' };
  const enviarHtml = async (_, jid, html) => generados.push(html);
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/arcade'), 'utf8'), {
    module, require: id => {
      if (id === '@qadeer-xtech/rich/games') return juegos;
      if (id === '../lib/utils') return utils;
      if (id === '../lib/enviar-html') return { enviarHtml };
      if (id === '../lib/test-tamano') return kb => kb;
      return {};
    },
  });
  const run = (pedido, senderJid) => module.exports.run({
    args: [pedido], senderJid, groupJid: 'grupo@g.us',
    sock: { sendMessage: async (_, content) => avisos.push(content.text) },
  });
  await run('tam50', 'invitado');
  await run('tam401', 'dueña');
  await run('tam50extra', 'dueña');
  await run('tam400', 'dueña');
  assert.deepEqual(generados, [400]);
  assert.match(avisos[0], /solo para owners/);
  assert.match(avisos[1], /400 KiB/);
});

const prefijo = '🎮';
const jid = '120363000000000001@g.us';
const utils = {
  getPrefix: () => prefijo,
  getBotName: () => 'Bot',
  aPrefijo: texto => texto?.replace(/(^|[\s(])!(?=\S)/g, (_, pre) => pre + prefijo),
  blockedCmds: {},
  blockedCmdMsgs: {},
};

function cargarLaboratorio() {
  const rutaUtils = require.resolve('../lib/utils');
  require.cache[rutaUtils] = { exports: utils };
  return require('../plugins/test');
}

test('el Arcade experimental navega con una portada nativa y solo abre el juego al elegir Jugar', async () => {
  const laboratorio = cargarLaboratorio();
  const enviados = [];
  const sock = {
    async waUploadToServer() {
      return { mediaUrl: 'https://example.test/portada', directPath: '/portada' };
    },
    async relayMessage(destino, message, opts) {
      assert.equal(destino, jid);
      if (message.interactiveMessage) assert.equal(opts.additionalNodes[0].tag, 'biz');
      enviados.push(proto.Message.decode(proto.Message.encode(message).finish()));
    },
  };
  const navegar = id => {
    const { command, args } = partesComando(id, prefijo);
    assert.equal(command, 'test');
    return laboratorio.run({ sock, groupJid: jid, args, reply: () => assert.fail('No esperaba texto') });
  };
  const filas = () => {
    const [boton] = enviados.at(-1).interactiveMessage.nativeFlowMessage.buttons;
    assert.equal(boton.name, 'single_select');
    const { sections } = JSON.parse(boton.buttonParamsJson);
    assert.ok(sections.every(s => s.rows.length <= 10));
    const opciones = sections.flatMap(s => s.rows);
    assert.ok(opciones.every(r => r.id.startsWith(`${prefijo}test arcade`)));
    return opciones;
  };
  await navegar(`${prefijo}test arcade`);
  assert.equal(enviados[0].interactiveMessage.header.imageMessage.directPath, '/portada');
  assert.ok(enviados[0].interactiveMessage.header.hasMediaAttachment);
  await navegar(filas().find(r => r.id.endsWith('categoria musica')).id);
  await navegar(filas().find(r => r.id.endsWith('ficha pianotiles')).id);
  await navegar(filas().find(r => r.id.endsWith('ayuda pianotiles')).id);
  assert.match(enviados.at(-1).interactiveMessage.body.text, /repite y acelera/);
  assert.equal(enviados.length, 4);
  await navegar(filas().find(r => r.title.includes('Jugar')).id);
  const datos = enviados[4].botForwardedMessage.message.richResponseMessage.unifiedResponse.data;
  const tab = JSON.parse(Buffer.from(datos)).embedded_screens[0].content[0].tabs[0];
  assert.equal(tab.tab_header, 'Piano Tiles');
  assert.equal(tab.sections[0].view_model.primitive.payload, require('../lib/juegos-piano-tiles'));
  assert.equal(enviados.length, 6);
});

test('el laboratorio ofrece navegación manual y no reenvía experimentos o juegos desconocidos', async t => {
  const laboratorio = cargarLaboratorio();
  const textos = [];
  const avisos = [];
  t.mock.method(console, 'error', (...args) => avisos.push(args));
  const ctx = {
    sock: { async relayMessage() { throw new Error('No disponible'); } },
    groupJid: jid, reply: ({ text }) => textos.push(text),
  };
  const ejecutar = (args, opciones) => laboratorio.run({ ...ctx, ...opciones, args });
  await ejecutar([]);
  await ejecutar(['menu']);
  await ejecutar(['arcade', 'tam50']);
  await ejecutar(['arcade', 'categoria', 'musica']);
  await ejecutar(['arcade', 'categoria', 'musica', 'texto']);
  await ejecutar(['arcade', 'ficha', 'tiles', 'texto']);
  await ejecutar(['arcade', 'categoria', 'musica'], { sockPrincipal: null });
  utils.blockedCmds[jid] = ['juegos'];
  t.after(() => delete utils.blockedCmds[jid]);
  await ejecutar(['arcade', 'piano']);
  assert.match(textos[0], /🎮test arcade/);
  assert.match(textos[1], /Experimento no encontrado/);
  assert.match(textos[2], /Juego no encontrado/);
  assert.match(textos[3], /🎮test arcade ficha piano texto/);
  assert.equal(textos[3], textos[4]);
  assert.match(textos[5], /Jugar — 🎮test arcade pianotiles\n/);
  assert.equal(textos[6], textos[3]);
  assert.match(textos[7], /Arcade está bloqueado/);
  assert.deepEqual(avisos, [['[TEST-ARCADE]', 'No disponible']]);
});
