const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
const vm = require('node:vm');
const { validarUrl } = require('../lib/http-publico');

async function cargar(t, consultar, { sinAudio = false, bloqueos = 0, cookies = false } = {}) {
  const datos = await fs.mkdtemp(path.join(tmpdir(), 'waos-playaudio-'));
  t.after(() => fs.rm(datos, { recursive: true, force: true }));
  const temporal = path.join(datos, 'tmp');
  await fs.mkdir(temporal);
  const ejecuciones = [];
  const errores = [];
  const archivoCookies = path.join(datos, 'cookies-originales.txt');
  if (cookies) await fs.writeFile(archivoCookies, 'original');
  const dependencias = {
    stellarwa: { consultar },
    'http-publico': { validarUrl },
    utils: { DATA_DIR: datos, TMP_DIR: temporal, aPrefijo: texto => texto },
    media: { async correrYtdlp(args) {
      ejecuciones.push(Array.from(args));
      const i = args.indexOf('--cookies');
      if (i >= 0) {
        assert.equal(await fs.readFile(args[i + 1], 'utf8'), 'original');
        await fs.writeFile(args[i + 1], 'modificado');
      }
      if (ejecuciones.length <= bloqueos) throw new Error('[youtube] x: Sign in to confirm you’re not a bot.');
      if (!sinAudio) await fs.writeFile(args[args.indexOf('-o') + 1].replace('%(ext)s', 'mp3'), 'audio de prueba');
      return 'Ejemplo / audio\n';
    } },
  };
  async function cargarModulo(ruta) {
    const module = { exports: {} };
    vm.runInNewContext(await fs.readFile(require.resolve(ruta), 'utf8'), {
      module, URL,
      console: { ...console, error: (...a) => errores.push(a.join(' ')) },
      process: { env: { YOUTUBE_COOKIES: archivoCookies, YTDLP_BIN: '/no/existe' } },
      require: id => dependencias[id.replace(/^(\.\.\/lib|\.)\//, '')] || require(id),
    });
    return module.exports;
  }
  dependencias.youtube = await cargarModulo('../lib/youtube');
  const plugins = await cargarModulo('../plugins/ytmp');
  return { audio: plugins.find(p => p.aliases?.includes('playaudio')), datos, temporal, ejecuciones, errores, archivoCookies };
}

test('playaudio mantiene Stellarwa como primera opción', async t => {
  const { audio, ejecuciones } = await cargar(t, async (ruta, params) => {
    assert.equal(ruta, '/dl/youtubeplay');
    assert.equal(params.query, 'ejemplo');
    assert.equal(params.type, 'mp3');
    return { json: { result: { title: 'Ejemplo', dl: 'https://example.test/audio.mp3', fileName: 'tema.mp3' } } };
  });
  const respuestas = [];
  await audio.run({ args: ['ejemplo'], reply: async contenido => respuestas.push(contenido) });
  assert.equal(respuestas.filter(r => r.audio).length, 1);
  assert.equal(respuestas[0].audio.url, 'https://example.test/audio.mp3');
  assert.equal(ejecuciones.length, 0);
});

test('playaudio usa yt-dlp si la API cae o su audio no se puede enviar, y conserva solo la caché', async t => {
  let apiCaida = true;
  const { audio, datos, temporal, ejecuciones } = await cargar(t, async () => {
    if (apiCaida) throw new Error('API 503');
    return { json: { result: { dl: 'https://example.test/caido.mp3', fileName: 'tema.mp3' } } };
  });
  const respuestas = [];
  async function reply(contenido) {
    if (contenido.audio?.url === 'https://example.test/caido.mp3') throw new Error('Audio no disponible');
    if (contenido.audio) assert.equal(await fs.readFile(contenido.audio.url, 'utf8'), 'audio de prueba');
    respuestas.push(contenido);
  }
  await audio.run({ args: ['ejemplo', 'local'], reply });
  apiCaida = false;
  await audio.run({ args: ['https://youtu.be/jNQXAC9IVRw?si=test'], reply });
  assert.deepEqual(ejecuciones.map(args => args.at(-1)), ['ytsearch1:ejemplo local', 'https://www.youtube.com/watch?v=jNQXAC9IVRw']);
  assert.equal(ejecuciones[0][ejecuciones[0].indexOf('--cache-dir') + 1], path.join(datos, 'yt-dlp-cache'));
  assert.ok(ejecuciones.every(args => args.includes('--no-cookies') && args.includes('--no-cookies-from-browser')));
  assert.deepEqual(respuestas.map(r => r.fileName), ['Ejemplo _ audio.mp3', 'Ejemplo _ audio.mp3']);
  assert.deepEqual(await fs.readdir(temporal), []);
  assert.ok((await fs.stat(path.join(datos, 'yt-dlp-cache'))).isDirectory());
});

test('playaudio no pasa enlaces ajenos a yt-dlp y avisa si no se genera MP3', async t => {
  const { audio, temporal, ejecuciones } = await cargar(t, async () => ({ json: { result: {} } }), { sinAudio: true });
  const respuestas = [];
  const reply = async ({ text }) => respuestas.push(text);
  await audio.run({ args: ['https://example.test/video'], reply });
  assert.match(respuestas.at(-1), /enlace a un video de YouTube/);
  assert.equal(ejecuciones.length, 0);
  await audio.run({ args: ['prueba'], reply });
  assert.match(respuestas.at(-1), /ni con Stellarwa ni con yt-dlp/);
  assert.deepEqual(await fs.readdir(temporal), []);
});

test('playaudio recurre a una copia de las cookies solo si YouTube bloquea', async t => {
  const { audio, temporal, ejecuciones, archivoCookies } = await cargar(t, async () => { throw new Error('504'); }, { bloqueos: 1, cookies: true });
  const respuestas = [];
  await audio.run({ args: ['prueba'], reply: async c => respuestas.push(c) });
  assert.equal(ejecuciones.length, 2);
  assert.ok(ejecuciones[0].includes('--no-cookies') && !ejecuciones[0].includes('--cookies'));
  assert.ok(ejecuciones[1].includes('--cookies') && !ejecuciones[1].includes('--no-cookies'));
  assert.equal(respuestas.filter(r => r.audio).length, 1);
  assert.equal(await fs.readFile(archivoCookies, 'utf8'), 'original');
  assert.deepEqual(await fs.readdir(temporal), []);
});

test('playaudio avisa si faltan las cookies o ya no sirven', async t => {
  for (const [cookies, intentos, registro] of [[false, 1, /no hay cookies/], [true, 2, /caducaron/]]) {
    const { audio, temporal, ejecuciones, errores } = await cargar(t, async () => { throw new Error('504'); }, { bloqueos: 2, cookies });
    const respuestas = [];
    await audio.run({ args: ['prueba'], reply: async c => respuestas.push(c) });
    assert.equal(ejecuciones.length, intentos);
    assert.match(errores.join('\n'), registro);
    assert.match(respuestas.at(-1).text, /renovar las cookies/);
    assert.deepEqual(await fs.readdir(temporal), []);
  }
});
