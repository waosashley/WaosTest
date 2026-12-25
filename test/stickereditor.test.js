require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const sharp = require('sharp');
require('../lib/tunel').abrirTunel = async (puerto, ruta) => ({ url: `http://127.0.0.1:${puerto}${ruta}`, proceso: new EventEmitter(), cerrar() {} });
const SC = require('../lib/stickercustom');
const Globo = require('../lib/globo');
const Dibujo = require('../lib/stickerdibujo');
const Panel = require('../lib/panel');
const comando = require('../plugins/stickercustom');

const plugins = new Map([['kick', { name: 'kick' }], ['menu', { name: 'menu', categorias: [] }]]);
Panel.preparar(plugins, () => null); // el editor no necesita WhatsApp
const svg = (w, h, dentro) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${dentro}</svg>`)).png().toBuffer();
const personaje = () => svg(300, 400, '<rect width="300" height="400" fill="#fff"/><rect x="50" y="50" width="200" height="300" fill="#00aa00"/><rect x="120" y="150" width="60" height="60" fill="#fff"/>');
const pixel = async (img, x, y) => { const { data, info } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return [...data.subarray((Math.round(y * info.height) * info.width + Math.round(x * info.width)) * 4).subarray(0, 4)]; };

let base, cookie;
test.before(async () => {
  let clave;
  [base, clave] = (await Panel.enlace()).split('/#clave=');
  cookie = (await fetch(`${base}/api/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave }) })).headers.get('set-cookie').split(';')[0];
});
test.after(() => Panel.cerrar());
const pedir = (ruta, cuerpo, cab = {}) => fetch(`${base}/${ruta}`, { method: cuerpo ? 'POST' : 'GET', body: cuerpo && (Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo)), headers: { 'X-Panel': '1', Cookie: cookie, ...cab } });
const subir = async img => (await pedir('api/stickers/imagen', img)).json();

test('crea, usa, renombra y borra un sticker desde el editor', async () => {
  const { id, conGlobo } = await subir(await personaje());
  assert.equal(conGlobo, false);
  const diseno = { ...Dibujo.DISENO, relleno: '#ffd9e6', transparente: true, capa: { ...Dibujo.DISENO.capa, sinFondo: true }, estilo: { ...Dibujo.DISENO.estilo, color: '#0000ff' } };
  const vista = await pedir('api/stickers/vista', { diseno, imagen: id, texto: 'Hola', media: true });
  assert.equal(vista.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await vista.arrayBuffer())).metadata()).width, 1000);

  const r = await pedir('api/stickers/guardar', { cmd: 'Miau', imagen: id, diseno });
  assert.deepEqual((await r.json()).lista.map(x => x.cmd), ['miau']);
  const plantilla = fs.readFileSync(path.join(SC.CARPETA, 'miau.png'));
  assert.equal((await pixel(plantilla, 0.99, 0.02))[3], 0, 'alrededor es transparente');
  assert.deepEqual(await pixel(plantilla, 0.25, 0.5), [255, 217, 230, 255], 'el globo tiene el color elegido');
  assert.equal((await pixel(plantilla, 0.57, 0.14))[3], 0, 'sin el fondo blanco del personaje');
  assert.equal((await pixel(plantilla, 0.77, 0.45))[3], 255, 'lo blanco de dentro del personaje se queda');

  // El comando usa el diseño guardado
  const enviados = [];
  await SC.buscar('miau').run({ sock: {}, msg: { message: {} }, groupJid: 'g@g.us', args: ['HHHHHH'], reply: async c => enviados.push(c) });
  const { data } = await sharp(enviados[0].sticker).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let azules = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 2] > 200 && data[i] < 60 && data[i + 1] < 60 && data[i + 3] > 200) azules++;
  assert.ok(azules > 200, 'el texto sale con el color elegido');

  assert.equal((await pedir('api/stickers/guardar', { cmd: 'gatito', anterior: 'miau', diseno })).status, 200);
  assert.deepEqual(fs.readdirSync(SC.CARPETA).sort(), ['gatito.capa.png', 'gatito.png']);
  assert.equal((await pedir('media/c/gatito')).status, 200);
  assert.equal((await pedir('media/c/miau')).status, 404);

  // Borrarlo desde WhatsApp no deja restos
  await comando.run({ sock: {}, msg: { message: {} }, args: ['del', '1'], reply: async () => {}, senderJid: '1@s.whatsapp.net' });
  assert.deepEqual(fs.readdirSync(SC.CARPETA), []);
});

test('reconoce una imagen que ya trae el globo oficial', async () => {
  const imagen = await sharp(SC.leerBase()).composite([{ input: await personaje(), left: 900, top: 300 }]).png().toBuffer();
  const s = await subir(imagen);
  assert.equal(s.conGlobo, true);
  assert.ok(s.interior.w > 0.3);
});

test('rechaza nombres, imágenes y rutas que no valen', async () => {
  const { id } = await subir(await personaje());
  const guardar = async x => { const r = await pedir('api/stickers/guardar', { imagen: id, diseno: Dibujo.DISENO, ...x }); return [r.status, (await r.json()).error]; };
  for (const cmd of ['', '../x', 'a b', 'gato1', 'demasiadolargo']) assert.match((await guardar({ cmd }))[1], /solo puede tener letras/);
  assert.match((await guardar({ cmd: 'kick' }))[1], /ya existe/);
  assert.match((await guardar({ cmd: 'constructor' }))[1], /ya existe/);
  assert.match((await guardar({ cmd: 'nuevo', imagen: null }))[1], /Sube primero/);
  assert.match((await guardar({ cmd: 'nuevo', imagen: 'x' }))[1], /caducó/);
  assert.equal((await pedir('api/stickers/imagen', Buffer.from('no es una imagen'))).status, 400);
  assert.equal((await pedir('media/c/..%2F..%2Fprincipal.json')).status, 404);
  for (const ruta of ['api/stickers', 'media/c/gatito']) assert.equal((await pedir(ruta, null, { Cookie: '' })).status, 401);
  assert.equal((await pedir('api/stickers/vista', { diseno: {} }, { 'X-Panel': '' })).status, 403);
  assert.deepEqual(SC.leerRegistro(), {});
});

test('los valores fuera de rango se corrigen y no se cuela código en el SVG', () => {
  const d = Dibujo.normalizar({
    tipo: 'otro', relleno: '"/><script>', capa: { x: 'a', w: 99, giro: Infinity }, interior: { x: 0.9, w: 5 }, estilo: { fuente: 'x', color: 'red', grosor: -3, max: 1e9 },
  }, Object.keys(Globo.FUENTES));
  assert.deepEqual([d.tipo, d.relleno, d.capa.x, d.capa.w, d.capa.giro], ['globo', '#ffffff', 0.56, 2, 0]);
  assert.ok(d.interior.x + d.interior.w <= 1);
  assert.deepEqual([d.estilo.fuente, d.estilo.color, d.estilo.grosor, d.estilo.max], ['clasica', '#000000', 0, 400]);
});

test('el texto nunca se sale de su zona, con cualquier letra', async () => {
  const W = 1000, H = 600, zona = { x: 100, y: 50, w: 400, h: 450 };
  for (const fuente of Object.keys(Globo.FUENTES)) {
    for (const texto of ['WWWW mmmm', 'illo jajaja lili', 'Una frase bastante más larga para que ocupe varias líneas', '<b>&"']) {
      const estilo = { ...Dibujo.DISENO.estilo, fuente, grosor: 0.15, borde: '#ff0000' };
      const img = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(await Globo.capasDeTexto(texto, zona, W, H, estilo)).png().toBuffer();
      const { info } = await sharp(img).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
      const x = -info.trimOffsetLeft, y = -info.trimOffsetTop;
      assert.ok(x >= zona.x && x + info.width <= zona.x + zona.w && y >= zona.y && y + info.height <= zona.y + zona.h, `${fuente}: ${texto} → ${x},${y} ${info.width}x${info.height}`);
      assert.ok(info.width > zona.w * 0.4, 'aprovecha el espacio');
    }
  }
});

test('el diseño de !scustom @usuario se guarda, se aplica y se restablece', async () => {
  assert.deepEqual(SC.opcionesCaliente(), {});
  const { caliente } = await (await pedir('api/stickers')).json();
  assert.equal(caliente.propio, false);
  const diseno = { ...caliente.diseno, relleno: '#fff3c4' };
  assert.equal((await pedir('api/stickers/guardar', { diseno })).status, 200);
  assert.equal(SC.opcionesCaliente().estilo.fuente, 'clasica');
  const foto = await svg(200, 200, '<rect width="200" height="200" fill="#ff0000"/>');
  const servidor = require('node:http').createServer((_q, res) => res.end(foto));
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const sock = { profilePictureUrl: async () => `http://127.0.0.1:${servidor.address().port}/` };
  const img = await SC.personajeDe(sock, '5@s.whatsapp.net');
  servidor.close();
  assert.deepEqual((await pixel(img, 0.25, 0.5)).slice(0, 3), [255, 243, 196]);
  assert.deepEqual((await pixel(img, 0.81, 0.6)).slice(0, 3), [255, 0, 0]);
  assert.equal((await (await pedir('api/stickers/borrar', { caliente: true })).json()).caliente.propio, false);
});
