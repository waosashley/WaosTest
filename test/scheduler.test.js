const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const codigo = fs.readFileSync(require.resolve('../lib/scheduler'), 'utf8');

test('un reinicio durante la cuenta atrás no marca la acción como completada', async () => {
  let ahora = Date.parse('2026-12-22T17:59:51Z');
  const dia = '2026-12-22';
  const jid = 'grupo@g.us';
  let guardado = [{ id: 1, groupJid: jid, action: 'apertura', time: '13:00', countdown: true, lastRun: null }];
  class Reloj extends Date { static now() { return ahora; } }
  function iniciar(conexion, sleep) {
    let tick;
    const module = { exports: {} };
    vm.runInNewContext(codigo, {
      module, Date: Reloj, Intl, console,
      require: () => ({ sleep, loadJSON: () => structuredClone(guardado), saveJSON: (_, valor) => { guardado = structuredClone(valor); } }),
      setInterval: fn => { tick = fn; return 1; },
    });
    module.exports.attach(conexion);
    tick();
  }
  iniciar({}, () => new Promise(() => {}));
  assert.equal(guardado[0].lastRun, null);
  ahora = Date.parse('2026-12-22T18:00:00Z');
  let cambios = 0;
  iniciar({
    async groupSettingUpdate(grupo, accion) {
      assert.equal(grupo, jid);
      assert.equal(accion, 'not_announcement');
      assert.equal(guardado[0].lastRun, null);
      cambios++;
    },
    async sendMessage(_, contenido) {
      if (!/^\d+$/.test(contenido.text)) assert.equal(guardado[0].lastRun, dia);
    },
  }, async () => {});
  await new Promise(setImmediate);
  assert.equal(cambios, 1);
  assert.equal(guardado[0].lastRun, dia);
});
