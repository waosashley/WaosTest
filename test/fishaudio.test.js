require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { fishTTS, modoActual } = require('../lib/fishaudio');
const U = require('../lib/utils');
const plugin = require('../plugins/fishaudio');

test('Fish Audio usa el modelo gratuito, envía la clave solo en la cabecera y explica los errores', async t => {
  const previa = process.env.FISH_API_KEY;
  t.after(() => { if (previa === undefined) delete process.env.FISH_API_KEY; else process.env.FISH_API_KEY = previa; });
  delete process.env.FISH_API_KEY;
  await assert.rejects(fishTTS('hola', { voz: 'v' }), /FISH_API_KEY/);

  process.env.FISH_API_KEY = 'secreta';
  let respuesta = () => new Response('RIFF');
  const llamada = t.mock.method(globalThis, 'fetch', async () => respuesta());
  assert.equal((await fishTTS('[happy] hola', { voz: 'v' })).toString(), 'RIFF');
  const [url, { headers, body }] = llamada.mock.calls[0].arguments;
  assert.equal(url, 'https://api.fish.audio/v1/tts');
  assert.equal(headers.model, 's3-pro-free');
  assert.equal(headers.authorization, 'Bearer secreta');
  assert.ok(!body.includes('secreta'));
  assert.deepEqual([JSON.parse(body).text, JSON.parse(body).reference_id], ['[happy] hola', 'v']);

  respuesta = () => Response.json({ message: 'Invalid Token' }, { status: 401 });
  await assert.rejects(fishTTS('hola', { voz: 'v' }), /no es válida/);
  respuesta = () => Response.json({ message: 'Reference not found' }, { status: 400 });
  await assert.rejects(fishTTS('hola', { voz: 'v' }), /Reference not found/);
});

test('!fishaudio cambia de modo solo para la dueña principal', async t => {
  let duena = false;
  t.mock.method(U, 'esPrincipalReal', () => duena);
  t.mock.method(globalThis, 'fetch', async () => new Response('RIFF'));
  process.env.FISH_API_KEY = 'secreta';
  t.after(() => { delete process.env.FISH_API_KEY; });
  const usar = async (...args) => { let r; await plugin.run({ args, senderJid: '1', reply: m => { r = m.text; } }); return r; };
  const modelo = async () => { await fishTTS('hola', { voz: 'v' }); return fetch.mock.calls.at(-1).arguments[1].headers.model; };

  assert.match(await usar('paid'), /Solo la dueña/);
  assert.equal(modoActual(), 'free');
  duena = true;
  await usar('PAID');
  assert.equal(await modelo(), 's3-pro');
  assert.match(await usar('gratis'), /Uso/);
  assert.equal(modoActual(), 'paid');
  assert.doesNotMatch(await usar(), /secreta/);
  await usar('free');
  assert.equal(await modelo(), 's3-pro-free');
});
