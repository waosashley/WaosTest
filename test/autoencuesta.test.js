require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const plugin = require('../plugins/autoencuesta');

const G = 'enc@g.us';
const BIEN = JSON.stringify({ pregunta: '¿Pizza o tacos?', opciones: ['Pizza 🍕', 'Tacos 🌮'], varias: false });
async function usar(escrito, quotedMessage, { ia = async () => BIEN, ...extra } = {}) {
  const encuestas = [], textos = [], pedidos = [];
  await plugin.run({
    sock: { sendMessage: async (j, c) => { assert.equal(j, G); encuestas.push(c.poll); } }, groupJid: G, args: escrito.split(' ').filter(Boolean),
    msg: { message: { extendedTextMessage: { contextInfo: { stanzaId: 'q', quotedMessage } } } }, reply: async m => { textos.push(m.text); },
    ia: async (p, e, img) => { pedidos.push([JSON.parse(e), img]); return ia(p, e, img); }, preparar: async () => Buffer.from('foto'), ...extra,
  });
  return { encuestas, textos, pedidos };
}

test('!autoencuesta crea la encuesta con el mensaje citado, una foto o el tema escrito', async () => {
  const r = await usar('con 2 opciones', { conversation: 'No sé si pedir pizza o tacos' });
  assert.deepEqual(r.encuestas, [{ name: '¿Pizza o tacos?', values: ['Pizza 🍕', 'Tacos 🌮'], selectableCount: 1 }]);
  assert.deepEqual(r.pedidos[0], [{ mensaje: 'No sé si pedir pizza o tacos', indicacion: 'con 2 opciones' }, undefined]);
  assert.deepEqual(r.textos, []);
  assert.deepEqual((await usar('qué cenamos')).pedidos[0], [{ mensaje: 'qué cenamos' }, undefined]);
  const foto = await usar('', { imageMessage: { caption: '¿Cuál?' } });
  assert.deepEqual([foto.pedidos[0][0], String(foto.pedidos[0][1])], [{ mensaje: '¿Cuál?' }, 'foto']);
  assert.equal((await usar('', { conversation: 'días' }, { ia: async () => BIEN.replace('false', 'true') })).encuestas[0].selectableCount, 0);
});

test('la encuesta siempre cumple los límites de WhatsApp', () => {
  const e = plugin.leerEncuesta('```json\n' + JSON.stringify({ pregunta: 'a'.repeat(400), opciones: ['Sí', 'sí ', '', null, 7, '😀'.repeat(80), ...Array.from({ length: 20 }, (_, i) => `op ${i}`)] }) + '\n```');
  assert.ok(e.pregunta.length <= 255);
  assert.equal(e.opciones.length, 12);
  assert.deepEqual(e.opciones.slice(0, 2), ['Sí', '7']);
  assert.ok(e.opciones.every(o => o.length <= 100 && o.isWellFormed()));
  assert.throws(() => plugin.leerEncuesta('{"pregunta":"¿?","opciones":["una"]}'), /opciones/);
});

test('avisa si no hay de dónde sacarla o si falla, y después se puede volver a usar', async () => {
  assert.match((await usar('')).textos[0], /Responde a un mensaje/);
  assert.match((await usar('', { viewOnceMessage: { message: { imageMessage: {} } } })).textos[0], /ver una vez/);
  assert.match((await usar('', { conversation: 'a'.repeat(10001) })).textos[0], /demasiado largo/);
  const mal = await usar('', { conversation: 'x' }, { ia: async () => 'no puedo' });
  assert.deepEqual(mal.encuestas, []);
  assert.match(mal.textos[0], /No pude crear/);
  assert.equal((await usar('', { conversation: 'x' })).encuestas.length, 1);
});
