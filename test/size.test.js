require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const size = require('../plugins/size');

const usar = async (args, quotedMessage) => { let r; await size.run({ msg: { message: { extendedTextMessage: { contextInfo: { quotedMessage } } } }, groupJid: 'g', args, reply: async m => { r = m.text; } }); return r; };
const largo = 'Hola a todos. '.repeat(50).trim(); // 699

test('!size explica su uso, y si el mensaje ya cabe lo deja igual sin llamar a la IA', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('no debía llamar'); });
  for (const [a, q] of [[[], { conversation: 'x' }], [['abc'], { conversation: 'x' }], [['2000'], undefined], [['2000'], { stickerMessage: {} }]]) assert.match(await usar(a, q), /Responde a un mensaje/);
  assert.match(await usar(['5'], { conversation: largo }), /entre 50 y 10000/);
  assert.match(await usar(['2000'], { conversation: largo }), /tiene 699 caracteres/);
  assert.match(await usar(['100'], { conversation: 'a'.repeat(30001) }), /demasiado largo/);
});

test('!size manda a la IA el texto o el pie de foto y contesta solo con el resultado', async t => {
  process.env.DEEPSEEK_API_KEY = 'secreta';
  t.after(() => { delete process.env.DEEPSEEK_API_KEY; });
  const pedido = t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content: 'b'.repeat(95) } }] }));
  for (const q of [{ conversation: largo }, { imageMessage: { caption: largo } }, { ephemeralMessage: { message: { extendedTextMessage: { text: largo } } } }]) assert.equal(await usar(['100'], q), 'b'.repeat(95));
  assert.equal(pedido.mock.callCount(), 3);
  assert.equal(JSON.parse(pedido.mock.calls[0].arguments[1].body).messages[1].content, largo);
});

test('nunca se pasa del límite: pide otra versión y, si no hay manera, corta por una frase', async () => {
  const con = (...largos) => { let i = 0; const ia = async () => { const n = largos[Math.min(i++, largos.length - 1)]; if (n instanceof Error) throw n; return 'x'.repeat(n); }; return size.ajustar(largo, 100, ia).then(r => [r.length, i]); };
  assert.deepEqual(await con(150, 90), [90, 2]);
  assert.deepEqual(await con(40, 95), [95, 2], 'demasiado corta: aprovecha el espacio');
  assert.deepEqual(await con(40, 130, 60), [60, 3], 'se queda con la más larga que cabe');
  assert.deepEqual(await con(70, new Error('caída')), [70, 2]);
  await assert.rejects(con(new Error('caída')), /caída/);
  const cortado = await size.ajustar(largo, 100, async () => largo);
  assert.ok(cortado.length <= 100 && cortado.endsWith('todos.'));
  const emoji = await size.ajustar(largo, 100, async () => '😀'.repeat(200));
  assert.ok(emoji.length <= 100 && emoji.isWellFormed());
});
