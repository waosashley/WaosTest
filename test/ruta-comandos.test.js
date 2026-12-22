const test = require('node:test');
const assert = require('node:assert/strict');
const { partesComando, permiteComando, colaPorChat } = require('../lib/ruta-comandos');

test('procesa todos los mensajes del lote, mantiene el orden por chat y aísla los fallos', async () => {
  const procesamiento = [];
  const errores = [];
  const { promise, resolve } = Promise.withResolvers();
  const correr = colaPorChat(async ({ message }) => {
    procesamiento.push(message);
    if (message === 'uno') await promise;
    if (message === 'dos') throw new Error('dos');
  }, e => errores.push(e.message));
  const msg = (remoteJid, message) => ({ key: { remoteJid }, message });

  await correr({ type: 'append', messages: [msg('a', 'histórico')] });
  const lote = correr({ type: 'notify', messages: [msg('a', 'uno'), msg('a', 'dos'), msg('b', 'otro'), {}] });
  const siguiente = correr({ type: 'notify', messages: [msg('a', 'tres')] });
  await new Promise(setImmediate);
  assert.deepEqual(procesamiento, ['uno', 'otro']);
  resolve();
  await Promise.all([lote, siguiente]);
  assert.deepEqual(procesamiento, ['uno', 'otro', 'dos', 'tres']);
  assert.deepEqual(errores, ['dos']);
});

test('reconoce prefijos Unicode y no interpreta identificadores ajenos como comandos', () => {
  assert.deepEqual(partesComando('🎮Grupo  abrir', '🎮'), { command: 'grupo', args: ['abrir'] });
  assert.deepEqual(partesComando('!menu', '!'), { command: 'menu', args: [] });
  assert.equal(partesComando('volver', '!'), null);
});

test('distingue delegación del subbot, admins y comandos privados de dueña', () => {
  assert.equal(permiteComando({}, { subbot: true }), false);
  assert.equal(permiteComando({}, { subbot: true, isAdmin: true }), true);
  assert.equal(permiteComando({ subbotPublic: true }, { subbot: true }), true);
  assert.equal(permiteComando({ subbotPublic: true }, {}), false);
  assert.equal(permiteComando({ privado: true, public: true }, { subbot: true, isAdmin: true }), false);
  assert.equal(permiteComando({ privado: true }, { privadoPrincipal: true, isOwner: true }), true);
});

test('el laboratorio queda disponible sin habilitar el Arcade experimental', async t => {
  const rutaUtils = require.resolve('../lib/utils');
  require.cache[rutaUtils] = { exports: { aPrefijo: texto => texto } };
  t.after(() => delete require.cache[rutaUtils]);
  const laboratorio = require('../plugins/test');
  const textos = [];
  for (const id of ['!test', '!test arcade piano']) {
    const { command, args } = partesComando(id, '!');
    assert.equal(command, laboratorio.name);
    await laboratorio.run({ args, reply: ({ text }) => textos.push(text) });
  }
  assert.match(textos[0], /No hay experimentos activos/);
  assert.match(textos[1], /Experimento no encontrado/);
});
