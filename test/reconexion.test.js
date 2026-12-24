const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { DisconnectReason } = require('@whiskeysockets/baileys');
const { crearReconexion, calcularEspera, ESPERA_MAXIMA_MS } = require('../lib/reconexion');

const asentar = () => new Promise(r => setImmediate(r));
const relojFalso = t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'log', () => {});
  return t.mock.method(console, 'error', () => {});
};
const avanzar = async (t, ms) => { t.mock.timers.tick(ms); await asentar(); };

test('la espera crece de 2 s a 5 min con variación y nunca pasa del máximo', () => {
  const medio = () => 0.5;
  assert.deepEqual([0, 1, 2, 3].map(n => calcularEspera(n, medio)), [2000, 4000, 8000, 16000]);
  assert.equal(calcularEspera(0, () => 0), 1600);
  assert.equal(calcularEspera(0, () => 1), 2400);
  for (const n of [8, 50, 5000]) assert.equal(calcularEspera(n, () => 1), ESPERA_MAXIMA_MS);
});

test('reintenta con espera creciente, sin duplicar temporizadores, y se reinicia al abrir', async t => {
  relojFalso(t);
  let conexiones = 0;
  const r = crearReconexion({ conectar: async () => { conexiones++; }, etiqueta: '[T]', azar: () => 0.5 });
  r.alCerrar(428);
  r.alCerrar(428);
  await avanzar(t, 1999);
  assert.equal(conexiones, 0);
  await avanzar(t, 1);
  assert.equal(conexiones, 1);
  await avanzar(t, 60_000);
  assert.equal(conexiones, 1);

  r.alCerrar(408);
  await avanzar(t, 3999);
  assert.equal(conexiones, 1);
  await avanzar(t, 1);
  assert.equal(conexiones, 2);

  r.alAbrir();
  r.alCerrar(408);
  await avanzar(t, 2000);
  assert.equal(conexiones, 3);
});

test('515 reconecta enseguida, pero si se repite sin abrir usa la espera', async t => {
  relojFalso(t);
  let conexiones = 0;
  const r = crearReconexion({ conectar: async () => { conexiones++; }, etiqueta: '[T]', azar: () => 0.5 });
  r.alCerrar(DisconnectReason.restartRequired);
  await avanzar(t, 1);
  assert.equal(conexiones, 1);
  r.alCerrar(DisconnectReason.restartRequired);
  await avanzar(t, 1);
  assert.equal(conexiones, 1);
  await avanzar(t, 2000);
  assert.equal(conexiones, 2);
});

test('403 y 440 no reconectan y lo explican en consola', async t => {
  const errores = relojFalso(t);
  const r = crearReconexion({ conectar: () => assert.fail('No debe reconectar'), etiqueta: '[T]' });
  for (const codigo of [DisconnectReason.forbidden, DisconnectReason.connectionReplaced]) {
    assert.equal(r.alCerrar(codigo), false);
    assert.match(errores.mock.calls.at(-1).arguments[0], new RegExp(`no se reconecta.*${codigo}`));
  }
  await avanzar(t, ESPERA_MAXIMA_MS);
});

test('si falla la reconexión programa otro intento, salvo que se cancele', async t => {
  relojFalso(t);
  let conexiones = 0, rechazar;
  const r = crearReconexion({
    conectar: () => { conexiones++; return new Promise((_, rej) => { rechazar = rej; }); },
    etiqueta: '[T]', azar: () => 0.5,
  });
  r.alCerrar(428);
  await avanzar(t, 2000);
  rechazar(new Error('sin red'));
  await asentar();
  await avanzar(t, 4000);
  assert.equal(conexiones, 2);
  r.cancelar();
  rechazar(new Error('sin red'));
  await asentar();
  await avanzar(t, ESPERA_MAXIMA_MS);
  assert.equal(conexiones, 2);

  r.alCerrar(428);
  r.cancelar();
  await avanzar(t, ESPERA_MAXIMA_MS);
  assert.equal(conexiones, 2);
});

// lib/subbot.js con sockets y disco falsos. `preparar` permite retener o hacer fallar una conexión a medias.
async function cargarSubbot() {
  const sockets = [];
  const borrados = [];
  const datos = {};
  const control = { preparar: async () => {} };
  const crearSocket = () => {
    const s = {
      ev: new EventEmitter(), user: { id: '1@s.whatsapp.net' }, cerrado: false,
      end() { this.cerrado = true; },
      sendMessage: async () => {}, groupMetadata: async () => ({ participants: [] }), groupParticipantsUpdate: async () => [],
      requestPairingCode: async () => 'ABCD1234',
      cerrar(codigo) { s.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: codigo } } } }); },
    };
    sockets.push(s);
    return s;
  };
  const deps = {
    fs: { readFileSync: () => '{"registered":true}', rmSync: ruta => borrados.push(ruta) },
    pino: () => ({}),
    '@whiskeysockets/baileys': {
      default: crearSocket, DisconnectReason,
      useMultiFileAuthState: async () => { await control.preparar(); return { state: { creds: { registered: true } }, saveCreds() {} }; },
      fetchLatestBaileysVersion: async () => ({ version: [] }),
    },
    './utils': { loadJSON: (a, d) => datos[a] ?? d, saveJSON: (a, v) => { datos[a] = v; } },
    './stickermeta': { instalarMetadatosStickers() {} },
    './ruta-comandos': require('../lib/ruta-comandos'),
    './reconexion': require('../lib/reconexion'),
    './cachegrupos': require('../lib/cachegrupos'),
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../lib/subbot'), 'utf8'), {
    module, __dirname, console, setTimeout: (...a) => setTimeout(...a),
    require: id => deps[id] ?? (id.startsWith('./') ? {} : require(id)),
  });
  await module.exports.iniciar(new Map(), () => null);
  return { lib: module.exports, sockets, borrados, control };
}

test('subbot: reconecta con un solo socket e ignora los cierres del anterior', async t => {
  relojFalso(t);
  const { sockets } = await cargarSubbot();
  sockets[0].cerrar(428);
  sockets[0].cerrar(428);
  assert.equal(sockets.length, 1);
  await avanzar(t, 2400);
  assert.equal(sockets.length, 2);
  sockets[0].cerrar(428);
  await avanzar(t, ESPERA_MAXIMA_MS);
  assert.equal(sockets.length, 2);
});

test('subbot: 403 y 440 conservan la sesión y loggedOut la borra', async t => {
  relojFalso(t);
  for (const [codigo, borradas] of [[403, 0], [440, 0], [401, 1]]) {
    const { sockets, borrados } = await cargarSubbot();
    sockets[0].cerrar(codigo);
    await avanzar(t, ESPERA_MAXIMA_MS);
    assert.equal(sockets.length, 1);
    assert.equal(borrados.length, borradas);
  }
});

test('subbot: off cancela la reconexión pendiente y la que está a medias', async t => {
  relojFalso(t);
  const { lib, sockets, control } = await cargarSubbot();
  sockets[0].cerrar(428);
  assert.equal(lib.apagar(), true);
  await avanzar(t, ESPERA_MAXIMA_MS);
  assert.equal(sockets.length, 1);

  await lib.encender();
  assert.equal(sockets.length, 2);
  for (const terminar of ['resolve', 'reject']) {
    sockets.at(-1).cerrar(428);
    const espera = Promise.withResolvers();
    control.preparar = () => espera.promise;
    await avanzar(t, 2400);
    lib.apagar();
    espera[terminar](new Error('sin red'));
    await asentar();
    await avanzar(t, ESPERA_MAXIMA_MS);
    assert.equal(lib.getSock(), null);
    control.preparar = async () => {};
    const antes = sockets.length;
    await lib.encender();
    assert.equal(sockets.length, antes + 1);
  }
});

test('subbot: si !subbot on falla sigue reintentando, salvo que se apague mientras tanto', async t => {
  relojFalso(t);
  const { lib, sockets, control } = await cargarSubbot();
  lib.apagar();
  control.preparar = async () => { throw new Error('sin red'); };
  await assert.rejects(lib.encender(), /sin red/);
  control.preparar = async () => {};
  await avanzar(t, 2400);
  assert.equal(sockets.length, 2);

  lib.apagar();
  const espera = Promise.withResolvers();
  control.preparar = () => espera.promise;
  const encendiendo = lib.encender();
  lib.apagar();
  espera.reject(new Error('sin red'));
  await encendiendo;
  await avanzar(t, ESPERA_MAXIMA_MS);
  assert.equal(sockets.length, 2);
});

test('subbot: una vinculación nueva cancela la reconexión pendiente', async t => {
  relojFalso(t);
  const { lib, sockets } = await cargarSubbot();
  sockets[0].cerrar(428);
  const vinculando = lib.vincular('521');
  await asentar();
  assert.equal(sockets.length, 2);
  await avanzar(t, 3000);
  assert.equal(await vinculando, 'ABCD-1234');
  await avanzar(t, ESPERA_MAXIMA_MS);
  assert.equal(sockets.length, 2);
  assert.equal(lib.getSock(), sockets[1]);
});
