require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const sharp = require('sharp');
require('../lib/tunel').abrirTunel = async puerto => ({ url: `http://127.0.0.1:${puerto}/`, proceso: new EventEmitter(), cerrar() {} });
const U = require('../lib/utils');
const SC = require('../lib/stickercustom');
const Dibujo = require('../lib/stickerdibujo');
const Caras = require('../lib/caras');
const { crearSitio } = require('../lib/sitio');

const cuadro = (width, height, background) => sharp({ create: { width, height, channels: 3, background } }).png().toBuffer();
const centro = async b => [...await sharp(b).extract({ left: 250, top: 250, width: 1, height: 1 }).removeAlpha().raw().toBuffer()];

test('cada personaje del bot tiene su cara', async () => {
  for (const a of Caras.PERSONAJES) {
    const cara = await Caras.recortar(fs.readFileSync(path.join(U.PLANTILLAS_DIR, a)), Dibujo.INTERIOR);
    const m = await sharp(cara).metadata();
    assert.deepEqual([m.format, m.width, m.height], ['webp', 512, 512], a);
  }
});

test('un sticker creado da su personaje, sin el globo; sin personaje no da nada', async () => {
  const diseno = Dibujo.normalizar({ fondo: { tipo: 'color', color: '#00ff00' } }, {});
  const capa = await cuadro(200, 200, '#0000ff');
  SC.guardarDiseno('azul', { plantilla: await Dibujo.componer(diseno, { capa }), imagenes: { capa }, diseno });
  const [r, g, b] = await centro(await Caras.deSticker('azul', SC.obtener('azul')));
  assert.ok(b > 230 && r < 30 && g < 30);
  SC.guardarDiseno('vacio', { plantilla: await Dibujo.componer(diseno, {}), imagenes: {}, diseno });
  assert.equal(await Caras.deSticker('vacio', SC.obtener('vacio')), null);
});

test('sin entrar solo salen los personajes del bot; los creados, con la sesión ya confirmada', async () => {
  const pedidos = [];
  const { alAzar } = Caras;
  Caras.alAzar = async creados => { pedidos.push(creados); return alAzar(creados); };
  const sitio = crearSitio({ etiqueta: 'X', cookie: '__Host-x', pagina: 'scustom.html', atender: async () => {}, pendiente: s => !s.datos.confirmada });
  const enlace = await sitio.enlace('ana');
  const base = enlace.split('#')[0];
  const logo = Cookie => fetch(`${base}logo`, { headers: Cookie ? { Cookie } : {} });
  const r = await logo();
  assert.equal(r.headers.get('content-type'), 'image/webp');
  assert.ok((await r.arrayBuffer()).byteLength > 1000);
  const e = await fetch(`${base}api/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave: enlace.split('=')[1] }) });
  const galleta = e.headers.get('set-cookie').split(';')[0];
  await logo(galleta);
  sitio.sesiones('ana')[0].datos.confirmada = true;
  await logo(galleta);
  assert.deepEqual(pedidos, [false, false, true]);
  sitio.cerrar();
});
