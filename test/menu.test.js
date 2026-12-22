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
