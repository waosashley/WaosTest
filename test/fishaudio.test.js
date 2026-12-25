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

test('!test vladimita entiende el nivel robótico y genera audio en todo el rango', async () => {
  const { separarNivel } = require('../lib/experimentos/vladimita');
  const { filtroRobot } = require('../lib/voz-robot');
  const { aOgg } = require('../lib/voz-fish');
  for (const t of ['3.5 (feliz) hola', '3,5 (feliz) hola', '(3.5) (feliz) hola']) assert.deepEqual(separarNivel(t), { nivel: 3.5, texto: '(feliz) hola' });
  for (const t of ['hola', '3gatos', '-1 hola', '']) assert.equal(separarNivel(t), null);
  assert.equal(filtroRobot(0), undefined);
  const pcm = Buffer.alloc(48000);
  for (let i = 0; i < 24000; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), i * 2);
  for (const nivel of [0.1, 3.5, 10]) {
    const ogg = await aOgg(['-f', 's16le', '-ar', '24000', '-ac', '1'], s => { s.end(pcm); }, filtroRobot(nivel));
    assert.equal(ogg.toString('latin1', 0, 4), 'OggS');
  }
});

test('reintenta una vez si Fish Audio falla por algo pasajero, y no si el error es definitivo', async () => {
  const { fishTTS } = require('../lib/fishaudio');
  const original = global.fetch;
  const clave = process.env.FISH_API_KEY;
  process.env.FISH_API_KEY = 'prueba';
  const colgada = () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); };
  const bien = () => new Response(Buffer.from('audio'));
  const probar = async (...respuestas) => {
    let llamadas = 0;
    global.fetch = async () => respuestas[llamadas++]();
    const fin = await fishTTS('hola', { voz: 'v', pausa: 0 }).then(String, e => e.message);
    return [fin, llamadas];
  };
  try {
    assert.deepEqual(await probar(bien), ['audio', 1]);
    assert.deepEqual(await probar(colgada, bien), ['audio', 2]);
    assert.deepEqual(await probar(() => new Response('{}', { status: 503 }), bien), ['audio', 2]);
    assert.deepEqual(await probar(colgada, colgada), ['Fish Audio tardó demasiado en responder', 2]);
    assert.deepEqual(await probar(() => new Response('{}', { status: 402 })), ['la cuenta de Fish Audio no tiene saldo', 1]);
  } finally {
    global.fetch = original;
    if (clave === undefined) delete process.env.FISH_API_KEY; else process.env.FISH_API_KEY = clave;
  }
});
