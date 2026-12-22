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
