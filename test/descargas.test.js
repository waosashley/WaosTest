const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable, Writable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const vm = require('node:vm');
const { validarUrl, limitarFlujo } = require('../lib/http-publico');

test('acepta enlaces web públicos y corta flujos que superen el límite', async () => {
  assert.equal(validarUrl('https://example.com/a'), 'https://example.com/a');
  assert.equal(validarUrl('file:///archivo'), null);
  const destino = () => new Writable({ write(_, encoding, cb) { cb(); } });
  const permitido = limitarFlujo(4);
  await pipeline(Readable.from([Buffer.from('ab'), Buffer.from('cd')]), permitido.flujo, destino());
  assert.equal(permitido.bytes(), 4);
  await assert.rejects(pipeline(
    Readable.from([Buffer.from('ab'), Buffer.from('cde')]), limitarFlujo(4).flujo, destino(),
  ), /supera el límite/);
});

test('guarda una descarga directa mediante streaming y deja libre el turno al terminar', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashp-descarga-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const temporal = path.join(dir, 'tmp');
  const { promise, resolve } = Promise.withResolvers();
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../lib/descargas'), 'utf8'), {
    module, Buffer, URL, AbortSignal,
    require(id) {
      if (id === './utils') return { DATA_DIR: dir, TMP_DIR: temporal, loadJSON: (_, valor) => valor, saveJSON() {} };
      if (id === './media') return {};
      if (id === './http-publico') return {
        validarUrl, limitarFlujo,
        async abrirHttp(url) {
          await promise;
          const res = Readable.from([Buffer.from('archivo')]);
          res.headers = { 'content-type': 'audio/mpeg', 'content-disposition': 'attachment; filename=\"demo.mp3\"' };
          res.statusCode = 200;
          return { res, url };
        },
      };
      return require(id);
    },
  });
  const { descargar, rutaDe } = module.exports;
  const url = 'https://example.com/recurso';
  const tareas = [descargar(url), descargar(url)];
  await assert.rejects(descargar(url), /dos descargas en curso/);
  resolve();
  const [archivo] = await Promise.all(tareas);
  assert.equal(archivo.nombre, 'demo.mp3');
  assert.equal(fs.readFileSync(rutaDe(archivo), 'utf8'), 'archivo');
  assert.equal((await descargar(url)).bytes, 7);
  assert.deepEqual(fs.readdirSync(temporal), []);
});

test('sigue los enlaces para compartir y baja la calidad si el vídeo supera el límite', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashp-share-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const compartido = 'https://www.facebook.com/share/v/abc/';
  const real = 'https://www.facebook.com/reel/123/';
  const intentos = [];
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../lib/descargas'), 'utf8'), {
    module, Buffer, URL, AbortSignal,
    require(id) {
      if (id === './utils') return { DATA_DIR: dir, TMP_DIR: path.join(dir, 'tmp'), loadJSON: (_, valor) => valor, saveJSON() {} };
      if (id === './media') return { async correrYtdlp(args) {
        const url = args.at(-1);
        const formato = args[args.indexOf('-f') + 1];
        intentos.push({ url, formato });
        if (url !== real) throw new Error(`Unsupported URL: ${url}`);
        // La mejor calidad supera el límite: yt-dlp termina sin generar archivo
        if (formato.startsWith('sd/')) fs.writeFileSync(args[args.indexOf('-o') + 1].replace('%(id)s.%(ext)s', '123.mp4'), 'video');
      } };
      if (id === './http-publico') return {
        validarUrl, limitarFlujo, async verificarDestino() {},
        async abrirHttp(url) {
          return { res: Object.assign(Readable.from([]), { statusCode: 200, headers: {} }), url: url === compartido ? real : url };
        },
      };
      return require(id);
    },
  });
  const { obtenerArchivo, liberar } = module.exports;
  const temp = await obtenerArchivo(compartido, { generico: false });
  assert.equal(temp.nombre, '123.mp4');
  assert.equal(temp.tipo, 'video');
  assert.deepEqual(intentos.map(i => i.url), [compartido, real, real]);
  liberar(temp);
  await assert.rejects(obtenerArchivo('https://example.com/otro', { generico: false }), /Unsupported URL/);
  assert.equal(intentos.length, 4);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'tmp')), []);
});
