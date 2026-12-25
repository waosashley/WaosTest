require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../lib/utils');
const A = require('../lib/apertura');
const open = require('../plugins/open');
const close = require('../plugins/close');

const jid = 'grupo@g.us';
const M = 60000;

test('entiende los tiempos y los escribe en español', () => {
  for (const [t, ms] of [['1m', M], ['30s', 30000], ['1h30m', 90 * M], ['1H 30M', 90 * M], ['2d', 2880 * M]]) assert.equal(A.parseTiempo(t), ms, t);
  for (const t of ['', '5', '0m', '-1m', '1.5m', 'm', 'hola', '1m1h']) assert.equal(A.parseTiempo(t), null, t);
  assert.equal(A.formatear(M), '1 minuto');
  assert.equal(A.formatear(90 * M + 2000), '1 hora, 30 minutos y 2 segundos');
});

test('!open y !close actúan ya, con retraso, se anulan y reintentan', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1e12 });
  t.mock.method(console, 'error', () => {});
  const ajustes = [];
  const avisos = [];
  let falla = false;
  const sock = {
    async groupSettingUpdate(j, a) { assert.equal(j, jid); if (falla) throw new Error('sin permiso'); ajustes.push(a); },
    async sendMessage(j, m) { avisos.push(m.text); },
  };
  const usar = async (plugin, texto = '') => {
    let r;
    await plugin.run({ sock, groupJid: jid, args: texto.split(' ').filter(Boolean), reply: m => { r = m.text; } });
    return r;
  };
  const guardadas = () => U.loadJSON('aperturas.json', []).map(p => p.accion);
  const pasar = async ms => { t.mock.timers.setTime(Date.now() + ms); await A.tick(); };
  A.attach(sock);

  assert.match(await usar(open), /abierto/);
  assert.deepEqual(ajustes.splice(0), ['not_announcement']);
  assert.match(await usar(open, '5'), /Uso/);
  assert.match(await usar(open, '8d'), /máximo/);

  let aviso;
  await open.run({ sock, groupJid: jid, args: ['1m'], subbot: true, reply: m => { aviso = m.text; } });
  assert.match(aviso, /bot principal/);
  assert.deepEqual(guardadas(), []);

  assert.match(await usar(open, '1m'), /se abrirá en \*1 minuto\*/);
  assert.deepEqual(guardadas(), ['open']);
  await pasar(59000);
  assert.deepEqual(ajustes, []);
  await pasar(1000);
  assert.deepEqual(ajustes.splice(0), ['not_announcement']);
  assert.match(avisos.pop(), /abierto/);
  assert.deepEqual(guardadas(), []);

  await usar(close, '1m');
  assert.match(await usar(open), /Sigue en pie: se cerrará en 1 minuto/);
  assert.match(await usar(close, 'cancelar'), /Cancelé/);
  assert.match(await usar(close, 'cancelar'), /nada que cancelar/);
  ajustes.length = 0;
  await pasar(2 * M);
  assert.deepEqual(ajustes, []);

  // Con el bot desconectado espera, y al volver respeta el orden.
  await usar(open, '2m');
  await usar(close, '1m');
  A.detach();
  await pasar(5 * M);
  assert.deepEqual(ajustes, []);
  A.attach(sock);
  await A.tick();
  assert.deepEqual(ajustes.splice(0), ['announcement', 'not_announcement']);

  avisos.length = 0;
  falla = true;
  await usar(close, '1s');
  for (let i = 0; i < 4; i++) { assert.deepEqual(avisos, []); await pasar(15000); }
  assert.match(avisos[0], /No pude hacer el cierre/);
  assert.deepEqual(guardadas(), []);
});
