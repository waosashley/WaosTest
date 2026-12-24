require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const { proto } = require('@whiskeysockets/baileys');
const html = require('../lib/juegos-piano');
const tiles = require('../lib/juegos-piano-tiles');
const { canciones } = require('../lib/juegos-piano-ritmo');

function conReloj(t, contenido) {
  let ahora = 0, siguiente;
  const errores = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errores.push(e));
  const { window } = new JSDOM(contenido, { runScripts: 'dangerously', virtualConsole, beforeParse(w) {
    w.Response = Response;
    w.DecompressionStream = DecompressionStream;
    w.innerWidth = 390;
    w.innerHeight = 760;
    w.performance.now = () => ahora;
    w.requestAnimationFrame = f => { siguiente = f; return 1; };
    w.cancelAnimationFrame = () => { siguiente = null; };
  } });
  t.after(() => window.close());
  return {
    $: id => window.document.getElementById(id),
    avance(ms) {
      ahora += ms;
      const actual = siguiente;
      siguiente = null;
      actual?.(ahora);
    },
    tecla(key) { window.dispatchEvent(new window.KeyboardEvent('keydown', { key })); },
    teclasVisibles: () => [...window.document.querySelectorAll('#teclas button:not([hidden])')],
    errores,
  };
}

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

test('Arcade abre juegos directamente desde el catálogo comprimido y conserva los comandos individuales', async t => {
  const utils = require.resolve('../lib/utils');
  const prefijo = '🎮';
  require.cache[utils] = { exports: {
    getPrefix: () => prefijo,
    getBotName: () => 'Arcade',
    aPrefijo: texto => texto?.replace(/(^|[\s(])!(?=\S)/g, (_, pre) => pre + prefijo),
  } };
  const arcade = require('../plugins/arcade');
  const { partesComando } = require('../lib/ruta-comandos');
  const tablas = [];
  const listas = [];
  const textos = [];
  const sock = { async sendMessage(_, mensaje) { textos.push(mensaje.text); }, async relayMessage(_, mensaje) {
    const original = proto.Message.decode(proto.Message.encode(mensaje).finish());
    if (original.interactiveMessage) {
      const boton = original.interactiveMessage.nativeFlowMessage.buttons[0];
      assert.equal(boton.name, 'single_select');
      listas.push(JSON.parse(boton.buttonParamsJson).sections);
      return;
    }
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
  await run(['tiles']);
  const tabTiles = tablas[4].embedded_screens[0].content[0].tabs[0];
  assert.equal(tabTiles.tab_header, 'Piano Tiles');
  assert.equal(tabTiles.sections[0].view_model.primitive.payload, tiles);
  assert.match(tablas[0].sections[0].view_model.primitive.payload, /"clicker":\{"name":"Núcleo Astral"/);
  await run(['astral']);
  const tabClicker = tablas[6].embedded_screens[0].content[0].tabs[0];
  assert.equal(tabClicker.tab_header, 'Núcleo Astral');
  assert.equal(tabClicker.sections[0].view_model.primitive.payload, require('../lib/juegos-clicker'));
  const catalogo = tablas[0].sections[0].view_model.primitive.payload;
  assert.ok(Buffer.byteLength(catalogo) < 100 * 1024, 'El catálogo jugable debe mantenerse por debajo del presupuesto');
  const { $: ver, errores } = conReloj(t, catalogo);
  const secciones = [...ver('categorias').children];
  assert.ok(secciones.length >= 4);
  assert.equal(ver('grid').childElementCount, 0);
  const juegos = [];
  for (const boton of secciones) {
    boton.click();
    do {
      juegos.push(...Array.from(ver('grid').children, carta => carta.querySelector('.nm').textContent));
      if (ver('siguiente').disabled) break;
      ver('siguiente').click();
    } while (true);
    ver('volver-categorias').click();
  }
  const { GAMES } = require('@qadeer-xtech/rich/games');
  assert.deepEqual(juegos.sort(), Object.values(GAMES).map(j => j.name).sort());
  secciones.find(b => b.textContent.includes('Progreso')).click();
  const fichaClicker = Array.from(ver('grid').children).find(b => b.textContent.includes('Núcleo Astral'));
  await fichaClicker.onclick({ currentTarget: fichaClicker });
  assert.equal(ver('vista').hidden, false);
  assert.equal(ver('marco').hidden, false);
  assert.equal(ver('marco').srcdoc, tabClicker.sections[0].view_model.primitive.payload);
  assert.equal(ver('marco').classList.contains('compacto'), true);
  ver('volver').click();
  assert.equal(ver('categoria').hidden, false);
  assert.equal(ver('marco').hasAttribute('srcdoc'), false);
  ver('volver-categorias').click();
  secciones.find(b => b.textContent.includes('Música')).click();
  const fichaPiano = Array.from(ver('grid').children).find(b => b.textContent.includes('Piano Arcade'));
  await fichaPiano.onclick({ currentTarget: fichaPiano });
  assert.equal(ver('marco').srcdoc, html);
  assert.equal(ver('marco').classList.contains('compacto'), false);
  assert.deepEqual(errores, []);

  await run(['lista']);
  const progreso = listas[0][0].rows.find(r => r.id.endsWith('lista progreso'));
  await run(partesComando(progreso.id, prefijo).args);
  const juego = listas[1][0].rows.find(r => r.id.endsWith('arcade clicker'));
  await run(partesComando(juego.id, prefijo).args);
  assert.deepEqual(tablas[8].embedded_screens, tablas[6].embedded_screens);
  await run(['texto']);
  assert.match(textos[0], /🎮arcade clicker/);
});

test('el modo Ritmo solo puntúa la nota correcta a tiempo y termina con el resultado', t => {
  const { $, avance, tecla, teclasVisibles, errores } = conReloj(t, html);
  const { notas, bpm } = canciones[0];
  $('modo-ritmo').click();
  assert.match($('cancion').selectedOptions[0].textContent, /Silent Night/);
  assert.deepEqual(teclasVisibles().map(b => Number(b.dataset.nota)), [...new Set(notas.map(([i]) => i))].sort((a,b) => a-b));
  $('velocidad').value = 'normal';
  $('iniciar-ritmo').click();
  teclasVisibles()[0].click();
  assert.match($('juicio').textContent, /Fuera de tiempo/);
  avance(1800);
  const atajos = 'awsedftgyhujk1234567890-=';
  for (const [i, duracion] of notas) {
    tecla(atajos[i]);
    avance(duracion * 60000 / bpm);
  }
  assert.match($('marcador').textContent, new RegExp(`^${notas.length * 100} pts`));
  assert.match($('juicio').textContent, /100 % de aciertos/);
  assert.equal($('pista').children.length, 0);

  $('iniciar-ritmo').click();
  avance(1970);
  assert.match($('juicio').textContent, /Se escapó/);
  assert.match($('marcador').textContent, /^0 pts/);
  $('modo-ritmo').click();
  assert.equal(teclasVisibles().length, 13);
  assert.equal($('pista').hidden, true);
  assert.deepEqual(errores, []);
});

test('Piano Tiles sigue tras varias vueltas y acelera sin acumular filas', t => {
  const { $, avance, errores } = conReloj(t, tiles);
  const total = Math.max(220, canciones[0].notas.length * 3);
  const tablero = $('tablero');
  const tiempos = [];
  $('inicio').click();
  for (let i = 0; i < total; i++) {
    let ms = 0;
    let correcta = tablero.querySelector('.activa');
    while ((!correcta || parseFloat(correcta.parentElement.style.top) < 85) && ms < 800) {
      avance(10);
      ms += 10;
      correcta = tablero.querySelector('.activa');
    }
    assert.ok(correcta && ms < 800, `Debe llegar la ficha ${i + 1}`);
    assert.ok(tablero.childElementCount <= 5, 'Las filas viejas deben salir del tablero');
    correcta.click();
    tiempos.push(ms);
  }
  assert.equal($('marcador').textContent, `${total} fichas`);
  assert.equal($('cancion').disabled, true);
  const tramo = desde => tiempos.slice(desde, desde + 10).reduce((a, b) => a + b);
  assert.ok(tramo(2) > tramo(55) && tramo(55) > tramo(100) && tramo(100) > tramo(200));
  avance(1100);
  assert.match($('estado').textContent, /Se escapó/);
  assert.ok($('estado').textContent.includes(`${total} fichas`));
  assert.deepEqual(errores, []);
});

test('Piano Tiles reinicia la puntuación y aún pierde por ficha clara o escapada', t => {
  const { $, avance, errores } = conReloj(t, tiles);
  $('inicio').click();
  $('tablero').querySelector('.activa').click();
  $('inicio').click();
  $('inicio').click();
  assert.equal($('marcador').textContent, '0 fichas');
  $('tablero').querySelector('.activa').parentElement.querySelector('.celda:not(.oscura)').click();
  assert.match($('estado').textContent, /ficha clara/);
  $('inicio').click();
  avance(1100);
  assert.match($('estado').textContent, /Se escapó/);
  assert.deepEqual(errores, []);
});
