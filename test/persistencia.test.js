const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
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

test('ia e ia2 comparten desde cero solo sus turnos del grupo hasta resetear o volver al historial', async t => {
  const dir = temporal(t);
  const grupo = 'grupo@g.us';
  const otro = 'otro@g.us';
  const llamadas = [];
  const backend = nombre => async (prompt, pregunta) => {
    llamadas.push({ nombre, prompt, pregunta });
    return `Respuesta: ${pregunta}`;
  };
  guardarJSON(path.join(dir, 'iaPerfiles.json'), { perfiles: { memoria: 'Perfil guardado' }, seleccionado: 'memoria' });
  const utils = {
    loadJSON: (archivo, defecto) => leerJSON(path.join(dir, archivo), defecto),
    saveJSON: (archivo, datos) => guardarJSON(path.join(dir, archivo), datos),
    comunidadDe: async () => null,
    isBotOwner: jid => jid === 'Beto',
    userNum: jid => jid,
    getPrefix: () => '#',
  };
  let perfiles, ia;
  const deps = {
    './utils': utils,
    '../lib/utils': utils,
    '../lib/stellarwa': { gptPrompt: backend('ia') },
    '../lib/deepseek': { deepseekPrompt: backend('ia2') },
    '../lib/nombres': { obtener: async (sock, jid) => jid },
    '../lib/historial': {
      tamanoCrudo: () => 0, leerResumen: () => '',
      recientes: () => ['Mensaje privado del historial normal'],
    },
  };
  function cargar(ruta) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require.resolve(ruta), 'utf8'), {
      module, console, require: id => id === '../lib/iaPerfiles' ? perfiles : id === './ia' ? ia : deps[id],
    });
    return module.exports;
  }
  perfiles = cargar('../lib/iaPerfiles');
  ia = cargar('../plugins/ia');
  let id = 0;
  const mensajes = [];
  const ctx = {
    sock: { groupMetadata: async () => ({ subject: 'Grupo', participants: [] }), groupFetchAllParticipating: async () => ({}) },
    groupJid: grupo, senderJid: 'Ana', isAdmin: true,
    reply: async ({ text }) => { mensajes.push(text); return { key: { id: String(++id) } }; },
  };
  const run = (texto, cambios) => ia.run({ ...ctx, ...cambios, args: texto.split(' ') });
  await run('help');
  assert.match(mensajes.at(-1), /#ia disable/);
  assert.match(mensajes.at(-1), /#ia history/);
  assert.equal(llamadas.length, 0);
  await run('disable', { isAdmin: false });
  assert.match(mensajes.at(-1), /Solo los admins/);

  await run('disable');
  await run('Primer dato');
  assert.doesNotMatch(llamadas.at(-1).prompt, /Perfil guardado|historial normal|Primer dato/);
  const citada = String(id);
  perfiles = cargar('../lib/iaPerfiles');
  ia = cargar('../plugins/ia');
  const ia2 = cargar('../plugins/ia2');
  const run2 = (texto, cambios) => ia2.run({ ...ctx, senderJid: 'Beto', ...cambios, args: texto.split(' ') });
  await run2('help');
  assert.match(mensajes.at(-1), /#ia2 disable/);
  assert.match(mensajes.at(-1), /#ia2 roleplay/);
  assert.equal(llamadas.length, 1);
  await run2('disable', { isAdmin: false });
  assert.match(mensajes.at(-1), /Solo los admins/);
  await run2('Segundo dato');
  assert.equal(llamadas.at(-1).nombre, 'ia2');
  assert.match(llamadas.at(-1).prompt, /"autor":"Ana","pregunta":"Primer dato","respuesta":"Respuesta: Primer dato"/);
  await ia.responderCita({ ...ctx, texto: 'Respuesta citada', citada });
  assert.match(llamadas.at(-1).prompt, /"autor":"Beto","pregunta":"Segundo dato"/);
  await run('Otra pregunta', { groupJid: otro });
  assert.equal(llamadas.at(-1).prompt, 'Perfil guardado');

  await run2('sel off');
  await run('Nuevo comienzo');
  assert.doesNotMatch(llamadas.at(-1).prompt, /Primer dato|Segundo dato|Respuesta citada/);
  await run2('history');
  await run('Pregunta normal');
  assert.match(llamadas.at(-1).prompt, /Mensaje privado del historial normal/);
  assert.doesNotMatch(llamadas.at(-1).prompt, /Nuevo comienzo|Perfil guardado/);
  await run('sel memoria');
  await run('Pregunta al perfil');
  assert.equal(llamadas.at(-1).prompt, 'Perfil guardado');
});

test('ia3 consulta el servidor local solo para owners y permite omitir el historial por grupo', async t => {
  const dir = temporal(t);
  const solicitudes = [];
  const respuestas = [];
  const module = { exports: {} };
  const deps = {
    '../lib/utils': {
      loadJSON: (archivo, defecto) => leerJSON(path.join(dir, archivo), defecto),
      saveJSON: (archivo, datos) => guardarJSON(path.join(dir, archivo), datos),
      isBotOwner: (jid, pn) => pn === 'owner',
      getPrefix: () => '!',
    },
    './ia': {
      responderConCompactado: async (backend, { pregunta, reply }) =>
        reply({ text: await backend('Historial compacto', pregunta) }),
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/ia3'), 'utf8'), {
    module, process: { env: {} }, console, AbortSignal, require: id => deps[id],
    fetch: async (url, { body }) => {
      solicitudes.push({ url, ...JSON.parse(body) });
      return Response.json({ choices: [{ message: { content: 'Respuesta local' } }] });
    },
  });
  const run = (texto, cambios) => module.exports.run({
    groupJid: 'grupo@g.us', senderJid: 'lid', senderPn: 'owner', args: texto.split(' '),
    reply: ({ text }) => { respuestas.push(text); }, ...cambios,
  });
  await run('memory off', { senderPn: 'visitante' });
  assert.match(respuestas.at(-1), /Solo owners/);
  assert.equal(solicitudes.length, 0);
  await run('Hola');
  assert.equal(solicitudes[0].url, 'http://127.0.0.1:8080/v1/chat/completions');
  assert.deepEqual(solicitudes[0].messages, [
    { role: 'system', content: 'Historial compacto' }, { role: 'user', content: 'Hola' },
  ]);
  await run('memory off');
  await run('Sin contexto');
  assert.deepEqual(solicitudes[1].messages, [{ role: 'user', content: 'Sin contexto' }]);
  assert.equal(respuestas.at(-1), 'Respuesta local');
  await run('Otro grupo', { groupJid: 'otro@g.us' });
  assert.equal(solicitudes[2].messages[0].role, 'system');
});
