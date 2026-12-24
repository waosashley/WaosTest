const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { crearCacheGrupos, CADUCIDAD_MS } = require('../lib/cachegrupos');

const G = 'grupo@g.us';

function crear(consultar) {
  const consultas = [];
  const sock = {
    ev: new EventEmitter(),
    groupMetadata: async jid => { consultas.push(jid); return consultar ? consultar(consultas.length) : { id: jid, n: consultas.length }; },
    groupParticipantsUpdate: async () => [{ status: '200' }],
  };
  const cache = crearCacheGrupos();
  cache.instalar(sock);
  return { sock, cache, consultas };
}

test('comparte la caché entre Baileys y los comandos, y caduca a los 5 minutos', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { sock, cache, consultas } = crear();
  const [a, b] = await Promise.all([sock.groupMetadata(G), cache.cachedGroupMetadata(G)]);
  assert.equal(a, b);
  t.mock.timers.tick(CADUCIDAD_MS - 1);
  await sock.groupMetadata(G);
  assert.equal(consultas.length, 1);
  t.mock.timers.tick(1);
  await sock.groupMetadata(G);
  assert.equal(consultas.length, 2);
  await sock.groupMetadata('otro@g.us');
  assert.equal(consultas.length, 3);
  assert.equal(await cache.cachedGroupMetadata('status@broadcast'), undefined);
  assert.equal(consultas.length, 3);
});

test('no guarda errores', async () => {
  const { sock, consultas } = crear(n => { if (n === 1) throw new Error('sin red'); return { n }; });
  const fallos = await Promise.allSettled([sock.groupMetadata(G), sock.groupMetadata(G)]);
  assert.deepEqual(fallos.map(f => f.status), ['rejected', 'rejected']);
  assert.equal(consultas.length, 1);
  assert.deepEqual(await sock.groupMetadata(G), { n: 2 });
});

test('se invalida con los eventos del grupo, al actualizar participantes y al cerrar', async () => {
  const { sock, consultas } = crear();
  const cambios = [
    () => sock.ev.emit('groups.update', [{ id: G, subject: 'Nuevo' }]),
    () => sock.ev.emit('group-participants.update', { id: G, participants: [], action: 'demote' }),
    () => sock.groupParticipantsUpdate(G, ['1@lid'], 'demote'),
    () => sock.ev.emit('connection.update', { connection: 'close' }),
  ];
  await sock.groupMetadata(G);
  for (const [i, cambiar] of cambios.entries()) {
    await cambiar();
    await sock.groupMetadata(G);
    assert.equal(consultas.length, i + 2);
  }
  sock.ev.emit('groups.update', [{ id: 'otro@g.us' }]);
  await sock.groupMetadata(G);
  assert.equal(consultas.length, cambios.length + 1);
});

test('invalida aunque falle groupParticipantsUpdate', async () => {
  const consultas = [];
  const sock = {
    ev: new EventEmitter(),
    groupMetadata: async jid => { consultas.push(jid); return {}; },
    groupParticipantsUpdate: async () => { throw new Error('tiempo agotado'); },
  };
  crearCacheGrupos().instalar(sock);
  await sock.groupMetadata(G);
  await assert.rejects(sock.groupParticipantsUpdate(G, ['1@lid'], 'demote'), /tiempo agotado/);
  await sock.groupMetadata(G);
  assert.equal(consultas.length, 2);
});

test('una respuesta pedida antes de un cambio no se guarda ni se comparte después', async () => {
  const respuestas = [Promise.withResolvers(), Promise.withResolvers()];
  const { sock, consultas } = crear(n => respuestas[n - 1].promise);
  const vieja = sock.groupMetadata(G);
  sock.ev.emit('group-participants.update', { id: G });
  const nueva = sock.groupMetadata(G);
  assert.equal(consultas.length, 2);
  respuestas[1].resolve({ admin: false });
  assert.deepEqual(await nueva, { admin: false });
  respuestas[0].resolve({ admin: true });
  await vieja;
  assert.deepEqual(await sock.groupMetadata(G), { admin: false });
  assert.equal(consultas.length, 2);
});
