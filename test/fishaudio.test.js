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

test('!loquendo usa la voz de Loquendo y, si Fish Audio falla o no hay clave, la local y al final la de Edge', async t => {
  const hijos = require('node:child_process'), { execFileSync, spawn } = hijos;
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
  // espeak-ng de mentira: así la prueba no depende de qué voces tenga instaladas el servidor
  let voces = [];
  const locales = [];
  t.mock.method(hijos, 'spawn', (bin, args, o) => {
    if (bin !== 'espeak-ng') return spawn(bin, args, o);
    const voz = args[args.indexOf('-v') + 1];
    locales.push(voz);
    if (!voces.includes(voz)) return spawn('false', [], o);
    require('node:fs').writeFileSync(args[args.indexOf('-w') + 1], wav);
    return spawn('true', [], o);
  });
  const ruta = require.resolve('../plugins/loquendo');
  delete require.cache[ruta]; // para que use ese espeak-ng
  const loquendo = require(ruta);
  const usar = async texto => { let r; await loquendo.run({ args: texto.split(' '), groupJid: 'g', msg: {}, sock: { sendMessage: async (_j, m) => { r = m; } }, reply: m => { r = m; } }); return r; };

  assert.equal((await usar('hola a todos')).audio.subarray(0, 4).toString(), 'OggS');
  const { text, reference_id: voz } = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  assert.deepEqual([text, voz, respaldo.mock.callCount()], ['hola a todos', loquendo.voz, 0]);
  const suena = async () => assert.equal((await usar('hola')).audio.subarray(0, 4).toString(), 'OggS');
  falla = true;
  voces = ['mb/mb-es2', 'es'];
  await suena();
  assert.deepEqual([locales.splice(0), respaldo.mock.callCount()], [['mb/mb-es2'], 0], 'si Fish Audio falla, la voz local');
  const pedidas = fetch.mock.callCount();
  delete process.env.FISH_API_KEY;
  voces = ['es'];
  await suena();
  assert.deepEqual([locales.splice(0), respaldo.mock.callCount(), fetch.mock.callCount()], [['mb/mb-es2', 'es'], 0, pedidas], 'sin clave no llama a Fish Audio');
  voces = [];
  await suena();
  assert.equal(respaldo.mock.callCount(), 1, 'sin voces locales, la de Edge');
  assert.match((await usar('...')).text, /Uso/);
});

test('!fishaudio auto: gratis; en el tope pasa al de pago, avisa una vez a la dueña y luego vuelve al gratis', async t => {
  const Fish = require('../lib/fishaudio');
  process.env.FISH_API_KEY = 'secreta';
  t.mock.method(U, 'esPrincipalReal', () => true);
  await plugin.run({ args: ['auto'], senderJid: '1', reply: async () => {} });
  assert.equal(modoActual(), 'auto');
  const avisos = [];
  const sock = { onWhatsApp: async n => (n.length === 12 ? [{ exists: true, jid: `${n}@s.whatsapp.net` }] : []), sendMessage: async (jid, m) => { avisos.push([jid, m.text]); } };
  Fish.preparar(() => sock);
  t.after(() => { delete process.env.FISH_API_KEY; Fish.cambiarModo('free'); Fish.preparar(() => null); });
  t.mock.method(console, 'error', () => {});
  t.mock.method(U, 'listarPrincipal', () => ['11111111111111', '222222222222']); // LID y teléfono
  let ahora = Date.now() + 1e10, gratis = 'ok', saldo = true, modelos = [];
  t.mock.method(Date, 'now', () => ahora);
  t.mock.method(globalThis, 'fetch', async (_u, { headers: { model } }) => {
    modelos.push(model);
    if (model === 's3-pro-free' && gratis !== 'ok') return Response.json({}, { status: gratis === 'caido' ? 500 : 429, headers: gratis === 'aLaVez' ? { 'x-fish-error-code': 'concurrency_exceeded' } : {} });
    return model === 's3-pro' && !saldo ? Response.json({}, { status: 402 }) : new Response('RIFF');
  });
  const usar = async () => { modelos = []; const r = await fishTTS('hola', { voz: 'v', pausa: 0 }).then(() => 'ok', e => e.message); await new Promise(setImmediate); return [r, ...modelos]; };
  const F = 's3-pro-free', P = 's3-pro', hora = 61 * 60 * 1000;

  assert.deepEqual(await usar(), ['ok', F]);
  for (gratis of ['aLaVez', 'caido']) assert.deepEqual((await usar()).slice(1), [F, F], `${gratis}: reintenta, pero no es el tope y no gasta saldo`);
  assert.equal(avisos.length, 0);
  gratis = 'tope';
  assert.deepEqual(await usar(), ['ok', F, P]);
  assert.deepEqual(await usar(), ['ok', P], 'no insiste con el gratis');
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0][0], '222222222222@s.whatsapp.net');
  assert.match(avisos[0][1], /de pago\* \(gasta/);
  ahora += hora;
  assert.deepEqual(await usar(), ['ok', F, P]);
  assert.equal(avisos.length, 1, 'un aviso al día');
  ahora += 24 * hora;
  saldo = false;
  assert.match((await usar())[0], /no tiene saldo/);
  assert.match(avisos[1][1], /no funcionó: la cuenta de Fish Audio no tiene saldo/);
  Fish.cambiarModo('free');
  assert.deepEqual((await usar()).slice(1), [F], 'en free nunca paga');
  Fish.cambiarModo('auto');
  gratis = 'ok';
  ahora += hora;
  assert.deepEqual(await usar(), ['ok', F]);
});

test('Fish Audio reintenta una vez si el fallo es pasajero, y no si es definitivo', async t => {
  process.env.FISH_API_KEY = 'secreta';
  t.after(() => { delete process.env.FISH_API_KEY; });
  t.mock.method(console, 'error', () => {});
  const colgada = () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); };
  const bien = () => new Response('audio');
  const error = (status, headers) => () => Response.json({}, { status, headers });
  let respuestas, llamadas;
  t.mock.method(globalThis, 'fetch', async () => respuestas[llamadas++]());
  const probar = async (...r) => {
    respuestas = r; llamadas = 0;
    return [await fishTTS('hola', { voz: 'v', pausa: 0 }).then(String, e => e.message), llamadas];
  };
  assert.deepEqual(await probar(bien), ['audio', 1]);
  assert.deepEqual(await probar(colgada, bien), ['audio', 2]);
  assert.deepEqual(await probar(error(503), bien), ['audio', 2]);
  assert.deepEqual(await probar(error(429, { 'x-fish-error-code': 'concurrency_exceeded' }), bien), ['audio', 2]);
  assert.deepEqual(await probar(colgada, colgada), ['Fish Audio tardó demasiado en responder', 2]);
  assert.deepEqual(await probar(error(402)), ['la cuenta de Fish Audio no tiene saldo', 1]);
  assert.deepEqual(await probar(error(429)), ['Fish Audio está ocupado, prueba en un momento', 1]);
});
