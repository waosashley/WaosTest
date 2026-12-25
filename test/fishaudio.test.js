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

test('!loquendo usa la voz de Loquendo y, si Fish Audio falla o no hay clave, la de respaldo', async t => {
  const { execFileSync } = require('node:child_process');
  const { EdgeTTS } = require('node-edge-tts');
  const { FFMPEG } = require('../lib/ffmpeg');
  if (!FFMPEG) return t.skip('sin ffmpeg');
  const sonido = f => execFileSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.3', '-f', f, 'pipe:1']);
  const wav = sonido('wav'), mp3 = sonido('mp3');
  process.env.FISH_API_KEY = 'secreta';
  t.after(() => { delete process.env.FISH_API_KEY; });
  let falla = false;
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => (falla ? Response.json({}, { status: 429 }) : new Response(wav)));
  const respaldo = t.mock.method(EdgeTTS.prototype, 'ttsPromise', async (_x, ruta) => require('node:fs').writeFileSync(ruta, mp3));
  const loquendo = require('../plugins/loquendo');
  const usar = async texto => { let r; await loquendo.run({ args: texto.split(' '), groupJid: 'g', msg: {}, sock: { sendMessage: async (_j, m) => { r = m; } }, reply: m => { r = m; } }); return r; };

  assert.equal((await usar('hola a todos')).audio.subarray(0, 4).toString(), 'OggS');
  const { text, reference_id: voz } = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  assert.deepEqual([text, voz, respaldo.mock.callCount()], ['hola a todos', loquendo.voz, 0]);
  falla = true;
  assert.equal((await usar('hola')).audio.subarray(0, 4).toString(), 'OggS');
  delete process.env.FISH_API_KEY;
  assert.equal((await usar('hola')).audio.subarray(0, 4).toString(), 'OggS');
  assert.deepEqual([fetch.mock.callCount(), respaldo.mock.callCount()], [2, 2]);
  assert.match((await usar('...')).text, /Uso/);
});
