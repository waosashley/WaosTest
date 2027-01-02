const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { limpiar } = require('../lib/limpiar-claves');

test('solo se borran las claves de mensajes de más de 7 días', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claves-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const poner = (nombre, dias) => {
    fs.writeFileSync(path.join(dir, nombre), '{}');
    const f = new Date(Date.now() - dias * 24 * 60 * 60e3);
    fs.utimesSync(path.join(dir, nombre), f, f);
  };
  poner('message-secret-vieja.json', 8);
  poner('message-secret-nueva.json', 6);
  for (const n of ['creds.json', 'session-1.json', 'pre-key-1.json', 'sender-key-1.json', 'lid-mapping-1.json']) poner(n, 60);
  assert.equal(await limpiar(dir), 1);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['creds.json', 'lid-mapping-1.json', 'message-secret-nueva.json', 'pre-key-1.json', 'sender-key-1.json', 'session-1.json']);
  assert.equal(await limpiar(path.join(dir, 'no-existe')), 0);
});

test('si hay demasiadas claves recientes se borran las más antiguas y nada más', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claves-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const poner = (nombre, minutos) => {
    fs.writeFileSync(path.join(dir, nombre), '{}');
    const f = new Date(Date.now() - minutos * 60e3);
    fs.utimesSync(path.join(dir, nombre), f, f);
  };
  for (let i = 1; i <= 5; i++) poner(`message-secret-${i}.json`, i);
  for (const n of ['creds.json', 'session-1.json', 'pre-key-1.json']) poner(n, 99);
  assert.equal(await limpiar(dir, Date.now(), 2), 3);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['creds.json', 'message-secret-1.json', 'message-secret-2.json', 'pre-key-1.json', 'session-1.json']);
  assert.equal(await limpiar(dir, Date.now(), 2), 0);
});
