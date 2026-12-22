const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const { proto } = require('@whiskeysockets/baileys');
const html = require('../lib/juegos-piano');

test('el teclado táctil afina en La=440, toca acordes y transpone por octavas', t => {
  const osciladores = [];
  const errores = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errores.push(e));
  const { window } = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(w) {
    w.innerWidth = 390;
    w.innerHeight = 760;
    w.AudioContext = class {
      state = 'running';
      currentTime = 1;
      destination = {};
      createOscillator() {
        const o = {
          frequency: { setValueAtTime: hz => { o.hz = hz; } },
          connect() {}, disconnect() {}, start() {},
          stop(tiempo) { o.fin = tiempo; },
        };
        osciladores.push(o);
        return o;
      }
      createGain() {
        return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelAndHoldAtTime() {} }, connect() {}, disconnect() {} };
      }
    };
  } });
  t.after(() => window.close());
  const $ = id => window.document.getElementById(id);
  const tecla = i => window.document.querySelector(`[data-nota="${i}"]`);
  function tocar(tipo, ...notas) {
    const changedTouches = notas.map(([identifier, i]) => ({ identifier, target: tecla(i) }));
    tecla(notas[0][1]).dispatchEvent(new window.TouchEvent(tipo, { changedTouches, bubbles: true, cancelable: true }));
  }
  tocar('touchstart', [1, 0], [2, 9]);
  assert.ok(Math.abs(osciladores[0].hz - 261.6256) < 0.001);
  assert.equal(osciladores[1].hz, 440);
  assert.ok(tecla(0).classList.contains('activa') && tecla(9).classList.contains('activa'));
  tocar('touchend', [1, 0]);
  assert.equal(osciladores[0].fin, 1.13);
  assert.ok(!tecla(0).classList.contains('activa') && tecla(9).classList.contains('activa'));
  $('subir').click();
  assert.ok(!tecla(9).classList.contains('activa'));
  $('timbre').value = 'sinte';
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'h' }));
  assert.equal(osciladores[2].hz, 880);
  assert.equal(osciladores[2].type, 'square');
  window.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'h' }));
  assert.ok(!tecla(9).classList.contains('activa'));

  const visibles = () => $('teclas').querySelectorAll('button:not([hidden])').length;
  assert.equal(visibles(), 13);
  $('girar').click();
  assert.equal(visibles(), 25);
  assert.ok(window.document.documentElement.classList.contains('girado'));
  tocar('touchstart', [3, 24]);
  assert.ok(Math.abs(osciladores[3].hz - 2093.0045) < 0.001);
  $('girar').click();
  assert.equal(visibles(), 13);
  assert.ok(!tecla(24).classList.contains('activa'));
  window.innerWidth = 760;
  window.innerHeight = 390;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(visibles(), 25);
  assert.equal($('girar').hidden, true);
  assert.ok(!window.document.documentElement.classList.contains('girado'));
  assert.deepEqual(errores, []);
});

test('Arcade incluye el piano en el catálogo y lo empaqueta a pantalla completa', async () => {
  const utils = require.resolve('../lib/utils');
  require.cache[utils] = { exports: { getPrefix: () => '!', getBotName: () => 'Arcade' } };
  const arcade = require('../plugins/arcade');
  const tablas = [];
  const sock = { async relayMessage(_, mensaje) {
    const original = proto.Message.decode(proto.Message.encode(mensaje).finish());
    const inner = original.botForwardedMessage.message;
    const datos = (inner.richResponseMessage || inner.protocolMessage.editedMessage.botForwardedMessage.message.richResponseMessage).unifiedResponse.data;
    tablas.push(JSON.parse(Buffer.from(datos)));
  } };
  const run = args => arcade.run({ sock, groupJid: '120363000000000001@g.us', args });
  await run([]);
  assert.match(tablas[0].sections[0].view_model.primitive.payload, /"piano":\{"name":"Piano Arcade"/);
  await run(['piano']);
  const tab = tablas[2].embedded_screens[0].content[0].tabs[0];
  assert.equal(tab.tab_header, 'Piano');
  assert.equal(tab.sections[0].view_model.primitive.payload, html);
  assert.deepEqual(tablas[3], tablas[2]);
});
