const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { iniciarDatos, leerJSON, guardarJSON } = require('../lib/datos');
const { crearHistorial } = require('../lib/historial');

function temporal(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashp-prueba-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('migra una vez sin copiar temporales ni sobrescribir datos activos', t => {
  const base = temporal(t);
  const legado = path.join(base, 'data');
  const activo = path.join(base, '.bot-data');
  fs.mkdirSync(path.join(legado, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(legado, 'tmp', 'trabajo'), '');
  guardarJSON(path.join(legado, 'estado.json'), { total: 3 });
  iniciarDatos(activo, legado);
  const ruta = path.join(activo, 'estado.json');
  assert.deepEqual(leerJSON(ruta), { total: 3 });
  assert.equal(fs.existsSync(path.join(activo, 'tmp')), false);
  guardarJSON(ruta, { total: 4 });
  iniciarDatos(activo, legado);
  assert.throws(() => guardarJSON(ruta, { n: 1n }), TypeError);
  assert.deepEqual(leerJSON(ruta), { total: 4 });
  assert.deepEqual(leerJSON(path.join(legado, 'estado.json')), { total: 3 });
  assert.deepEqual(fs.readdirSync(activo), ['estado.json']);
});

test('importa ambos historiales sin duplicar, conserva el resumen y expira mensajes antiguos', t => {
  const dir = temporal(t);
  const jid = 'grupo@g.us';
  const fuentes = [{ jid, nombre: 'Grupo' }];
  const archivo = 'grupo_g.us';
  let ahora = Date.UTC(2026, 11, 22);
  const fila = (x, t = ahora) => JSON.stringify({ t, n: 'Ana', x }) + '\n';
  fs.mkdirSync(path.join(dir, 'historial'));
  fs.mkdirSync(path.join(dir, 'historial-completo'));
  fs.writeFileSync(path.join(dir, 'historial', `${archivo}.resumen.txt`), 'Resumen original');
  fs.writeFileSync(path.join(dir, 'historial', `${archivo}.jsonl`), fila('actual'));
  fs.writeFileSync(path.join(dir, 'historial-completo', `${archivo}.jsonl`),
    fila('expirado', ahora - 31 * 86400000) + fila('archivado', ahora - 1) + fila('actual'));
  let h = crearHistorial(dir, () => ahora);
  try {
    assert.equal(h.leerResumen(jid), 'Resumen original');
    assert.deepEqual(h.recientes(fuentes, 100), ['Ana: actual']);
    assert.deepEqual(h.recientes(fuentes, 100, true), ['Ana: archivado', 'Ana: actual']);
    h.registrar(jid, 'Ana', 'nuevo');
    assert.deepEqual(h.recientes(fuentes, 13, true), ['Ana: nuevo']);
  } finally { h.cerrar(); }
  h = crearHistorial(dir, () => ahora);
  try {
    assert.deepEqual(h.recientes(fuentes, 100, true), ['Ana: archivado', 'Ana: actual', 'Ana: nuevo']);
    ahora += 31 * 86400000;
    assert.deepEqual(h.recientes(fuentes, 100, true), []);
  } finally { h.cerrar(); }
});

test('compacta una vez por grupo sin perder mensajes que llegan durante el resumen', async t => {
  const h = crearHistorial(temporal(t));
  const jid = 'grupo@g.us';
  const fuentes = [{ jid, nombre: 'Grupo' }];
  try {
    h.registrar(jid, 'Ana', 'primero');
    h.registrar(jid, 'Ana', 'segundo');
    const { promise, resolve } = Promise.withResolvers();
    const tarea = h.compactar(jid, 100, async (anterior, texto) => {
      assert.equal(anterior, '');
      assert.equal(texto, 'Ana: primero');
      return promise;
    });
    const paralela = h.compactar(jid, 100, () => assert.fail('Resumen duplicado'));
    h.registrar(jid, 'Ana', 'tercero');
    resolve('Resumen');
    assert.deepEqual(await Promise.all([tarea, paralela]), [true, false]);
    assert.equal(h.leerResumen(jid), 'Resumen');
    assert.deepEqual(h.recientes(fuentes, 100), ['Ana: segundo', 'Ana: tercero']);
    assert.deepEqual(h.recientes(fuentes, 100, true), ['Ana: primero', 'Ana: segundo', 'Ana: tercero']);
  } finally { h.cerrar(); }
});
