const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');
const clicker = require('../lib/juegos-clicker');

test('el diagnóstico de tamaño solo genera tarjetas acotadas para owners', async () => {
  const module = { exports: {} };
  const generados = [];
  const avisos = [];
  const juegos = { GAMES: {}, PACKS: {}, ALIASES: {} };
  const utils = { getPrefix: () => '!', isBotOwner: jid => jid === 'dueña' };
  const enviarHtml = async (_, jid, html) => generados.push(html);
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/arcade'), 'utf8'), {
    module, require: id => {
      if (id === '@qadeer-xtech/rich/games') return juegos;
      if (id === '../lib/utils') return utils;
      if (id === '../lib/enviar-html') return { enviarHtml };
      if (id === '../lib/test-tamano') return kb => kb;
      return {};
    },
  });
  const run = (pedido, senderJid) => module.exports.run({
    args: [pedido], senderJid, groupJid: 'grupo@g.us',
    sock: { sendMessage: async (_, content) => avisos.push(content.text) },
  });
  await run('tam50', 'invitado');
  await run('tam401', 'dueña');
  await run('tam50extra', 'dueña');
  await run('tam400', 'dueña');
  assert.deepEqual(generados, [400]);
  assert.match(avisos[0], /solo para owners/);
  assert.match(avisos[1], /400 KiB/);
});

function nucleo(t, { semilla, local = true, azar = .5 } = {}) {
  let ahora = 20_000_000, reloj;
  const errores = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errores.push(e));
  const { window } = new JSDOM(clicker, {
    ...(local ? { url: 'https://arcade.example.test' } : {}),
    runScripts: 'dangerously', virtualConsole, beforeParse(w) {
      w.Date.now = () => ahora;
      w.Math.random = () => azar;
      w.matchMedia = () => ({ matches: true });
      w.setInterval = fn => { reloj = fn; };
      if (semilla) w.localStorage.setItem('waos-nucleo-astral-v1', JSON.stringify(semilla));
    },
  });
  t.after(() => window.close());
  const $ = id => window.document.getElementById(id);
  return {
    $, reloj: ms => { ahora += ms; reloj(); },
    compra: id => window.document.querySelector(`[data-mejora="${id}"]`),
    estado() {
      $('ver-progreso').click();
      $('exportar').click();
      return JSON.parse(window.atob($('codigo').value));
    },
    importar(obj) {
      $('ver-progreso').click();
      $('codigo').value = window.btoa(JSON.stringify(obj));
      $('importar').click();
    },
    errores,
  };
}

test('Núcleo Astral combina compras, automatización, turbo, cometas y logros', t => {
  const { $, reloj, compra, estado, errores } = nucleo(t);
  assert.match($('energia').textContent, /^\$0 USD$/);
  assert.equal($('pantalla-mejoras').hidden, true);
  $('ver-mejoras').click();
  assert.equal($('pantalla-mejoras').hidden, false);
  assert.equal($('pantalla-nucleo').hidden, true);
  assert.match(compra('sonda').querySelector('.precio').textContent, /^\$30/);
  assert.equal(compra('reactor').hidden, true);
  $('mejoras-siguiente').click();
  assert.equal(compra('reactor').hidden, false);
  assert.equal(compra('sonda').hidden, true);
  $('mejoras-anterior').click();
  assert.equal(compra('sonda').disabled, true);
  $('ver-nucleo').click();
  for (let i = 0; i < 25; i++) $('nucleo').click();
  assert.match($('combo').textContent, /×2/);
  assert.equal($('turbo').disabled, false);
  $('ver-mejoras').click();
  $('lote').click();
  assert.equal(compra('sonda').disabled, true);
  $('lote').click();
  compra('sonda').click();
  const comprada = estado();
  assert.ok(comprada.mejoras.sonda > 1);
  assert.ok(comprada.energia < 30 * Math.pow(1.19, comprada.mejoras.sonda));
  reloj(2000);
  assert.equal(estado().energia, comprada.energia + 2 * comprada.mejoras.sonda);
  $('ver-nucleo').click();
  $('turbo').click();
  const turbo = estado();
  assert.equal(turbo.carga, 0);
  assert.equal(turbo.turbos, 1);
  reloj(10000);
  assert.equal(estado().energia, turbo.energia + (8 * 3 + 2) * comprada.mejoras.sonda);
  reloj(12000);
  $('ver-nucleo').click();
  assert.equal($('cometa').hidden, false);
  $('cometa').click();
  const atrapado = estado();
  assert.equal(atrapado.cometas, 1);
  assert.equal(atrapado.carga, 8);
  assert.equal($('cometa').hidden, true);
  $('cometa').click();
  assert.equal(estado().energia, atrapado.energia);
  for (const log of ['pulso', 'combo', 'turbo', 'cometa']) assert.ok(atrapado.logros.includes(log));
  assert.deepEqual(errores, []);
});

test('Núcleo Astral restaura sin almacenamiento y solo asciende tras confirmar', t => {
  const { $, estado, importar, errores } = nucleo(t, { local: false });
  assert.match($('guardado').textContent, /no permite guardar/);
  const inicio = estado();
  importar({ ...inicio, mejoras: { sonda: -1 }, energia: 1000 });
  assert.match($('evento').textContent, /Código no válido/);
  assert.equal(estado().energia, 0);
  importar({ ...inicio, energia: 10000, ganada: 15000, mejoras: { sonda: 2 }, logros: ['energia'] });
  $('ascender').click();
  assert.equal(estado().estrellas, 0);
  $('cancelar').click();
  $('ascender').click();
  $('ascender').click();
  const ascendida = estado();
  assert.equal(ascendida.estrellas, 1);
  assert.deepEqual(ascendida.mejoras, {});
  assert.deepEqual(ascendida.logros, ['energia', 'ascenso']);
  const antes = ascendida.energia;
  $('ver-nucleo').click();
  $('nucleo').click();
  assert.ok(Math.abs(estado().energia - antes - 1.575) < 1e-8);
  assert.deepEqual(errores, []);
});

test('Núcleo Astral recupera hasta dos horas de producción automática local', t => {
  const semilla = {
    v: 1, fecha: 1_000_000, energia: 20, ganada: 20, mejoras: { sonda: 1 }, logros: ['energia'],
    toques: 0, combo: 0, cometas: 0, turbos: 0, estrellas: 0, carga: 0, sonido: false,
  };
  const { $, estado, errores } = nucleo(t, { semilla });
  assert.match($('evento').textContent, /\+\$7\.2K mientras no estabas/);
  assert.match($('energia').textContent, /^\$7\.22K USD$/);
  assert.equal(estado().energia, 7220);
  assert.deepEqual(errores, []);
});
