require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const leer = require('./leer-mensaje');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const sharp = require('sharp');
const { proto } = require('@whiskeysockets/baileys');
require('../lib/tunel').abrirTunel = async (puerto, ruta) => ({ url: `http://127.0.0.1:${puerto}${ruta}`, proceso: new EventEmitter(), cerrar() {} });
const U = require('../lib/utils');
const SC = require('../lib/stickercustom');
const Perfiles = require('../lib/scustom-perfiles');
const Globo = require('../lib/globo');
const Globos = require('../panel/globos');
const Dibujo = require('../lib/stickerdibujo');
const Panel = require('../lib/panel');
const Sitio = require('../lib/scustom-sitio');
const comando = require('../plugins/stickercustom');

U.activarDuenaPrincipal('100@s.whatsapp.net');
const ANA = ['521111@s.whatsapp.net', '9001@lid'], BETO = ['521222@s.whatsapp.net', '9002@lid'], DUENA = ['100@s.whatsapp.net', '9000@lid'];
Panel.preparar(new Map([['kick', { name: 'kick' }], ['saludo', { name: 'saludo' }], ['menu', { name: 'menu', categorias: [] }]]), () => null);

const svg = (w, h, dentro) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${dentro}</svg>`)).png().toBuffer();
const personaje = () => svg(300, 400, '<rect width="300" height="400" fill="#fff"/><rect x="50" y="50" width="200" height="300" fill="#00aa00"/><rect x="120" y="150" width="60" height="60" fill="#fff"/>');
const pixel = async (img, x, y) => { const { data, info } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const i = (Math.round(y * info.height) * info.width + Math.round(x * info.width)) * 4; return [...data.subarray(i, i + 4)]; };

// Escribe !scustom y devuelve lo que manda el bot
async function escribir([pn, lid], args = [], { nombre = 'Alguien', falla = false, lidMapping } = {}) {
  const privados = [], grupo = []; // privados: [destinatario, mensaje, grupo] de lo cifrado para una sola persona
  await comando.run({
    sock: {
      user: { id: '999:1@s.whatsapp.net' }, sendMessage: async (jid, c) => { grupo.push(c.text); },
      groupMetadata: async () => ({ addressingMode: 'lid' }), getUSyncDevices: async ([jid]) => [{ jid }], assertSessions: async () => {},
      signalRepository: { encryptMessage: async ({ jid, data }) => ({ type: 'msg', ciphertext: { jid, data } }), lidMapping },
      sendNode: async n => {
        if (falla) throw new Error('no');
        const { jid, data } = n.content[0].content;
        assert.equal(jid, n.attrs.participant);
        privados.push([jid, { text: leer(proto.Message.decode(data.subarray(0, data.length - data.at(-1)))) }, n.attrs.to]);
      },
    },
    msg: { pushName: nombre }, groupJid: '1@g.us', args, senderJid: lid, senderPn: pn, reply: async c => grupo.push(c.text),
  });
  return { privados, grupo };
}
async function entrar(enlace) {
  const [base, clave] = enlace.split('/#clave=');
  const r = await fetch(`${base}/api/entrar`, { method: 'POST', headers: { 'X-Panel': '1' }, body: JSON.stringify({ clave }) });
  const set = r.headers.get('set-cookie') || '';
  const cookie = set.split(';')[0];
  const pedir = (ruta, cuerpo, cab = {}) => fetch(`${base}/${ruta}`, { method: cuerpo ? 'POST' : 'GET', body: cuerpo && (Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo)), headers: { 'X-Panel': '1', Cookie: cookie, ...cab } });
  return { status: r.status, set, cookie, base, pedir, json: async (...a) => (await pedir(...a)).json(), subir: async img => (await pedir('scustom/imagen', img)).json() };
}
const enlaceDe = r => /http\S+/.exec(r.privados[0][1].text)[0];
const sesion = async (quien, o) => entrar(enlaceDe(await escribir(quien, [], o)));
const guardar = async (s, x) => { const r = await s.pedir('scustom/guardar', { diseno: {}, imagenes: {}, ...x }); return [r.status, await r.json()]; };

test.afterEach(() => { Sitio.cerrar(); Panel.cerrar(); for (const c of Object.keys(SC.leerRegistro())) SC.eliminar(c); U.saveJSON('scustomPerfiles.json', {}); });

test('el enlace solo lo ve quien lo pide, sirve una vez y no lleva datos de la persona', async () => {
  const r = await escribir(ANA, [], { nombre: 'Ana' });
  assert.equal(r.privados.length, 1, 'solo a sus dispositivos');
  assert.deepEqual([r.privados[0][0], r.privados[0][2]], [ANA[1], '1@g.us'], 'en el grupo, cifrado solo para Ana');
  assert.match(r.privados[0][1].text, /Este mensaje solo lo puedes ver tú$/);
  assert.ok(r.grupo.every(t => !/http|clave|521111|9001/.test(t)), 'en el grupo no sale el enlace');
  const enlace = enlaceDe(r);
  assert.doesNotMatch(enlace, /521111|9001/);
  const s = await entrar(enlace);
  assert.match(s.set, /^__Host-scustom=[0-9a-f]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
  assert.equal((await entrar(enlace)).status, 401);
  const datos = await (await s.pedir('scustom/lista')).text();
  assert.match(datos, /"nombre":"Ana"/);
  assert.doesNotMatch(datos, /521111|9001|perfiles|whatsapp/);
  const pagina = await s.pedir('');
  assert.match(pagina.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal(pagina.headers.get('referrer-policy'), 'no-referrer');
  assert.doesNotMatch(await pagina.text(), /googleapis|EDITOR_JS|api\/datos|api\/guardar|!panel/);
});

test('si no se le puede enviar, el enlace queda anulado y no se enseña', async () => {
  const r = await escribir(ANA, [], { falla: true });
  assert.match(r.grupo.at(-1), /No pude enviarte el enlace/);
  assert.ok(r.grupo.every(t => !/http/.test(t)));
});

test('desde el editor público no se llega a nada del panel, ni con su sesión en el otro sitio', async () => {
  const s = await sesion(ANA);
  for (const ruta of ['api/datos', 'api/estado', 'api/analiticas', `media/s/${'1'.repeat(64)}`]) assert.equal((await s.pedir(ruta)).status, 404, ruta);
  for (const ruta of ['api/guardar', 'api/accion']) assert.equal((await s.pedir(ruta, { a: 'reiniciar' })).status, 404, ruta);
  assert.equal((await s.pedir('scustom/bloquear', { perfil: Object.keys(Perfiles.leer())[0], si: true })).status, 404);
  const panel = await entrar(await Panel.enlace());
  const valor = s.cookie.split('=')[1];
  for (const Cookie of [s.cookie, `__Host-panel=${valor}`]) assert.equal((await panel.pedir('api/estado', null, { Cookie })).status, 401);
  assert.equal((await s.pedir('scustom/lista', null, { Cookie: panel.cookie.replace('panel', 'scustom') })).status, 401);
  assert.equal((await s.pedir('scustom/lista', null, { Cookie: '' })).status, 401);
  assert.equal((await s.pedir('scustom/guardar', {}, { 'X-Panel': '' })).status, 403);
});

test('cada quien ve y cambia solo lo suyo; la dueña, todo', async () => {
  const ana = await sesion(ANA, { nombre: 'Ana' });
  const { id, fondoBlanco } = await ana.subir(await personaje());
  assert.equal(fondoBlanco, true);
  assert.equal((await guardar(ana, { cmd: 'smiau', imagenes: { capa: id } }))[0], 200);
  const beto = await sesion(BETO, { nombre: 'Beto' });
  assert.deepEqual((await beto.json('scustom/lista')).lista, []);
  assert.equal((await beto.pedir('scustom/plantilla?cmd=smiau')).status, 404);
  assert.equal((await beto.pedir('scustom/imagen?cmd=smiau&ranura=capa')).status, 404);
  assert.equal((await beto.pedir(`scustom/imagen?id=${id}`)).status, 400, 'ni las imágenes sin guardar');
  assert.equal((await beto.pedir('scustom/borrar', { cmd: 'smiau' })).status, 400);
  assert.match((await guardar(beto, { cmd: 'smiau', anterior: 'smiau' }))[1].error, /ya no existe/);
  assert.match((await guardar(beto, { cmd: 'smiau' }))[1].error, /ya existe/);
  assert.match((await guardar(beto, { cmd: 'sotro', imagenes: { capa: id } }))[1].error, /caducó/);
  // Con "true" pide la imagen guardada del sticker anterior: si es ajeno, tampoco
  assert.match((await guardar(beto, { cmd: 'sotro', anterior: 'smiau', imagenes: { capa: true } }))[1].error, /ya no existe/);
  assert.equal((await beto.pedir('scustom/texto', { diseno: { tipo: 'completa' }, imagenes: { capa: true }, anterior: 'smiau', texto: 'x' })).status, 400);

  const panel = await entrar(await Panel.enlace());
  let d = await panel.json('scustom/lista');
  const perfil = d.perfiles.find(p => p.nombre === 'Ana');
  assert.deepEqual(perfil.ids.sort(), ['+521111', 'LID 9001']);
  assert.equal(d.lista[0].dueno, perfil.id);
  assert.equal((await panel.pedir('scustom/plantilla?cmd=smiau')).status, 200);
  // La dueña lo edita y le cambia el nombre: sigue siendo de Ana
  assert.equal((await guardar(panel, { cmd: 'gatita', anterior: 'smiau', imagenes: { capa: true } }))[0], 200);
  assert.deepEqual((await ana.json('scustom/lista')).lista.map(x => x.cmd), ['gatita']);
  assert.equal((await guardar(ana, { cmd: 'gatita', anterior: 'gatita', imagenes: { capa: true } }))[0], 200, 'Ana conserva el nombre que le puso la dueña');
  assert.equal((await guardar(panel, { cmd: 'nuevo', perfil: perfil.id }))[0], 200);
  assert.equal(SC.obtener('nuevo').dueno, perfil.id);
  // Bloquear corta la sesión abierta y no deja pedir otra
  d = await panel.json('scustom/bloquear', { perfil: perfil.id, si: true });
  assert.equal(d.perfiles.find(p => p.id === perfil.id).bloqueado, true);
  assert.equal((await ana.pedir('scustom/lista')).status, 401);
  assert.equal((await escribir(ANA)).privados.length, 0);
  assert.equal((await beto.pedir('scustom/lista')).status, 200);
});

test('una persona es un solo perfil con su número o su LID, y pedir otro enlace cierra el anterior', async () => {
  const soloLid = await sesion([null, ANA[1]]);
  await guardar(soloLid, { cmd: 'suno' });
  const soloPn = await sesion([null, ANA[0]]);
  await guardar(soloPn, { cmd: 'sdos' });
  assert.equal(Object.keys(Perfiles.leer()).length, 2, 'aún no se sabe que son la misma persona');
  const lidMapping = { getLIDForPN: async () => '9001:3@lid', getPNForLID: async () => '521111:3@s.whatsapp.net' };
  const junta = await sesion([null, ANA[1]], { lidMapping });
  assert.equal(Object.keys(Perfiles.leer()).length, 1);
  assert.deepEqual((await junta.json('scustom/lista')).lista.map(x => x.cmd).sort(), ['sdos', 'suno']);
  assert.equal((await soloLid.pedir('scustom/lista')).status, 401);
  assert.equal((await soloPn.pedir('scustom/lista')).status, 401);
  assert.match((await escribir(ANA, ['salir'])).grupo[0], /Cerré tu editor/);
  assert.equal((await junta.pedir('scustom/lista')).status, 401);
  assert.match((await escribir(ANA, ['add', 'miau'])).grupo[0], /abre tu editor de stickers/);
});

test('reglas de nombres y máximo de stickers', async () => {
  const s = await sesion(ANA);
  const error = async x => (await guardar(s, x))[1].error;
  for (const cmd of ['', '../x', 's b', 'sgato1', 'sdemasiadolargo']) assert.match(await error({ cmd }), /solo puede tener letras/);
  assert.match(await error({ cmd: 'miau' }), /Escribe un nombre/, 'sin la s no puede');
  assert.match(await error({ cmd: 'saludo' }), /ya existe/);
  for (const c of 'abcdefghij') assert.equal((await guardar(s, { cmd: `s${c}` }))[0], 200);
  assert.match(await error({ cmd: 'sk' }), /Ya tienes 10/);
  assert.equal((await guardar(s, { cmd: 'sz', anterior: 'sa' }))[0], 200, 'editar sí puede');
  const d = await sesion(DUENA);
  assert.equal((await guardar(d, { cmd: 'libre' }))[0], 200);
  assert.match((await guardar(d, { cmd: 'constructor' }))[1].error, /ya existe/);
  assert.equal(SC.buscar('constructor'), null);
});

test('las imágenes subidas pierden los datos ocultos y se rechaza lo que no es foto', async () => {
  const s = await sesion(ANA);
  const conDatos = await sharp(await personaje()).jpeg().withExif({ IFD0: { Artist: 'Secreto' }, IFD3: { GPSLatitudeRef: 'N' } }).toBuffer();
  assert.ok((await sharp(conDatos).metadata()).exif);
  const { id } = await s.subir(conDatos);
  assert.equal((await sharp(Buffer.from(await (await s.pedir(`scustom/imagen?id=${id}`)).arrayBuffer())).metadata()).exif, undefined);
  for (const mala of [Buffer.from('hola'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), await svg(700, 20, '')]) assert.equal((await s.pedir('scustom/imagen', mala)).status, 400);
  assert.equal((await s.pedir('scustom/imagen', Buffer.alloc(9 * 1024 * 1024))).status, 400);
  let ultimo;
  for (let i = 0; i < 26; i++) ultimo = await s.pedir('scustom/imagen', Buffer.from('x'));
  assert.match((await ultimo.json()).error, /Vas muy rápido/);
});

test('el sticker guardado sale con el globo, el fondo y el personaje elegidos', async () => {
  const s = await sesion(ANA);
  const { id } = await s.subir(await personaje());
  const base = (await s.json('scustom/lista')).nuevo;
  const diseno = { ...base, globo: { ...base.globo, relleno: { ...base.globo.relleno, color: '#ffd9e6' } }, capa: { x: 0.3, y: 0.55, w: 0.3, giro: 0, sinFondo: true }, estilo: { ...base.estilo, color: '#0000ff' } };
  const vista = await s.pedir('scustom/texto', { diseno, texto: 'Hola', media: true });
  assert.equal(vista.headers.get('content-type'), 'image/webp');
  await guardar(s, { cmd: 'smiau', imagenes: { capa: id }, diseno });
  const plantilla = fs.readFileSync(path.join(SC.CARPETA, 'smiau.png'));
  assert.deepEqual(await pixel(plantilla, 0.5, 0.25), [255, 217, 230, 255]);
  assert.equal((await pixel(plantilla, 0.95, 0.95))[3], 0, 'sin fondo');
  assert.equal((await pixel(plantilla, 0.31, 0.56))[3], 0, 'sin el blanco del personaje');
  assert.equal((await pixel(plantilla, 0.45, 0.72))[3], 255, 'lo blanco de dentro se queda');
  const enviados = [];
  await SC.buscar('smiau').run({ sock: {}, msg: { message: {} }, groupJid: 'g@g.us', args: ['HHHHHH'], reply: async c => enviados.push(c) });
  const { data } = await sharp(enviados[0].sticker).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let azules = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 2] > 200 && data[i] < 60 && data[i + 1] < 60 && data[i + 3] > 200) azules++;
  assert.ok(azules > 200);
  // Fondo de color y con imagen propia
  await guardar(s, { cmd: 'smiau', anterior: 'smiau', imagenes: { capa: true, fondo: id }, diseno: { ...diseno, fondo: { tipo: 'imagen' } } });
  assert.deepEqual(fs.readdirSync(SC.CARPETA).sort(), ['smiau.capa.png', 'smiau.fondo.png', 'smiau.png']);
  assert.equal((await pixel(fs.readFileSync(path.join(SC.CARPETA, 'smiau.png')), 0.95, 0.95))[3], 255);
  await s.pedir('scustom/borrar', { cmd: 'smiau' });
  assert.deepEqual(fs.readdirSync(SC.CARPETA), []);
});

test('los stickers de antes no cambian y solo los toca la dueña', async () => {
  const interior = { x: 0.07, y: 0.09, w: 0.4, h: 0.79 }, img = await personaje();
  fs.writeFileSync(path.join(SC.CARPETA, 'viejo.png'), img);
  U.saveJSON('stickercustom.json', { viejo: { archivo: 'viejo.png', interior, maxima: true } });
  const antes = JSON.stringify(SC.leerRegistro());
  const ana = await sesion(ANA), panel = await entrar(await Panel.enlace());
  assert.deepEqual((await ana.json('scustom/lista')).lista, []);
  assert.equal((await ana.pedir('scustom/borrar', { cmd: 'viejo' })).status, 400);
  const x = (await panel.json('scustom/lista')).lista[0];
  assert.deepEqual([x.dueno, x.diseno.tipo, x.diseno.interior], [null, 'completa', interior]);
  assert.equal(JSON.stringify(SC.leerRegistro()), antes);
  assert.ok(fs.readFileSync(path.join(SC.CARPETA, 'viejo.png')).equals(img));
  assert.equal((await guardar(panel, { cmd: 'viejo', anterior: 'viejo', imagenes: { capa: true }, diseno: x.diseno }))[0], 200);
  assert.equal(SC.obtener('viejo').dueno, undefined);
});

test('los valores raros se corrigen y no se cuela código en el SVG', () => {
  const malo = '"/><script>';
  const d = Dibujo.normalizar({ lienzo: 'toString', globo: { forma: '__proto__', x: 0.9, w: 5, linea: malo, relleno: { tipo: 'nada', color: malo, escala: 1e9 }, cola: { tipo: malo, x: 'a' } }, fondo: { tipo: 'rayos', color2: malo, escala: -1 }, capa: { w: 99, giro: Infinity }, estilo: { fuente: 'constructor', color: 'red', max: 1e9 } }, Globo.FUENTES);
  assert.deepEqual([d.lienzo, d.globo.forma, d.globo.linea, d.globo.relleno.tipo, d.globo.cola.tipo, d.capa.w, d.capa.giro, d.estilo.fuente, d.estilo.max], ['cuadrado', 'redondo', '#000000', 'color', 'punta', 2, 0, 'clasica', 400]);
  assert.ok(d.globo.x + d.globo.w <= 1);
  assert.doesNotMatch(Globos.globo(d, 1024, 1024) + Globos.fondo(d, 1024, 1024), /script/);
});

test('cada globo tiene su texto dentro y cada fondo se dibuja', async () => {
  for (const forma of Object.keys(Globos.FORMAS)) {
    if (forma === 'ninguno') continue;
    const d = Dibujo.normalizar({ globo: { forma, cola: { tipo: 'no' } } }, Globo.FUENTES);
    const img = await Dibujo.componer(d, {}), i = d.interior;
    for (const [u, v] of [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.5, 0.5]]) assert.equal((await pixel(img, i.x + i.w * u, i.y + i.h * v))[3], 255, `${forma} ${u},${v}`);
  }
  for (const tipo of Object.keys(Globos.RELLENOS)) {
    const img = await Dibujo.componer(Dibujo.normalizar({ fondo: { tipo } }, Globo.FUENTES), {});
    assert.equal((await pixel(img, 0.02, 0.98))[3], tipo === 'nada' ? 0 : 255, tipo);
  }
});

test('el texto nunca se sale de su zona, con cualquier letra', async () => {
  const W = 1000, H = 600, zona = { x: 100, y: 50, w: 400, h: 450 };
  for (const fuente of Object.keys(Globo.FUENTES)) {
    for (const texto of ['WWWW mmmm', 'illo jajaja lili', 'Una frase bastante más larga para que ocupe varias líneas', '<b>&"']) {
      const estilo = { ...Dibujo.DISENO.estilo, fuente, grosor: 0.15, borde: '#ff0000' };
      const img = await sharp(await Dibujo.vacio(W, H)).composite(await Globo.capasDeTexto(texto, zona, W, H, estilo)).png().toBuffer();
      const { info } = await sharp(img).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
      const x = -info.trimOffsetLeft, y = -info.trimOffsetTop;
      assert.ok(x >= zona.x && x + info.width <= zona.x + zona.w && y >= zona.y && y + info.height <= zona.y + zona.h, `${fuente}: ${texto} → ${x},${y} ${info.width}x${info.height}`);
    }
  }
  // Muchísimas letras distintas no rompen el dibujo
  const raras = Array.from({ length: 480 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('');
  assert.ok((await Globo.capasDeTexto(raras, zona, W, H, Dibujo.DISENO.estilo)).length);
});

test('!scustom @usuario y !scustom yo hacen el sticker sin abrir el editor', async () => {
  const foto = await svg(200, 200, '<rect width="200" height="200" fill="#ff0000"/>');
  const servidor = require('node:http').createServer((_q, res) => res.end(foto));
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const fotos = [], salida = [];
  const lanzar = async (args, contextInfo) => {
    await comando.run({
      sock: { profilePictureUrl: async jid => { fotos.push(jid); return `http://127.0.0.1:${servidor.address().port}/`; }, signalRepository: { lidMapping: { getPNForLID: async () => '520@s.whatsapp.net' } } },
      msg: { message: { extendedTextMessage: { contextInfo } } }, groupJid: 'g@g.us', senderJid: '510@lid', senderPn: '511@s.whatsapp.net', args, reply: async c => salida.push(c),
    });
    return salida.at(-1);
  };
  const conTexto = await lanzar(['@520', 'hola'], { mentionedJid: ['521@lid'] });
  assert.equal((await sharp(conTexto.sticker).metadata()).format, 'webp', conTexto.text);
  const citada = { conversation: '' };
  assert.ok((await lanzar(['yo', 'hola'], { quotedMessage: citada })).sticker);
  assert.deepEqual(fotos, ['521@lid', '510@lid']);
  assert.match((await lanzar(['hola'])).text, /@usuario/, 'texto suelto: explica cómo se usa');
  assert.equal(Sitio.abierto(), false);
  assert.deepEqual(Perfiles.leer(), {}, 'ni crea un perfil');
  servidor.close();
});

test('la foto respondida sin texto va donde se puso, y con texto sigue como siempre', async () => {
  const roja = await svg(100, 100, '<rect width="100" height="100" fill="#ff0000"/>'), quoted = { imageMessage: {} };
  const s = await sesion(ANA), base = (await s.json('scustom/lista')).nuevo;
  assert.equal(base.estilo.sola, null);
  // Abajo a la derecha, fuera del globo
  const z = base.interior, c = { x: 0.6, y: 0.6, w: 0.3, h: 0.3 }, sola = { x: (c.x - z.x) / z.w, y: (c.y - z.y) / z.h, w: c.w / z.w, h: c.h / z.h };
  const esRoja = async (img, x, y) => { const [r, g, b, a] = await pixel(img, x, y); return a > 200 && r > 200 && g < 70 && b < 70; };
  const Baileys = require('@whiskeysockets/baileys');
  const usar = async (cmd, args) => {
    const enviados = [], { imagen } = await prepararFoto(roja);
    await SC.buscar(cmd).run({ sock: { logger: null }, msg: { key: { remoteJid: 'g@g.us' }, message: { extendedTextMessage: { contextInfo: { stanzaId: '1', quotedMessage: { imageMessage: imagen } } } } }, groupJid: 'g@g.us', args, reply: async m => enviados.push(m) });
    return enviados[0].sticker || assert.fail(enviados[0].text);
  };
  // La foto se descarga cifrada, como la da WhatsApp
  async function prepararFoto(img) {
    const { mediaKey, encFilePath } = await Baileys.encryptedStream(img, 'image', {});
    const cifrada = fs.readFileSync(encFilePath); fs.rmSync(encFilePath, { force: true });
    const real = globalThis.fetch;
    globalThis.fetch = async (u, o) => (String(u).includes('mmg.whatsapp.net') ? new Response(cifrada) : real(u, o));
    limpiar.push(() => { globalThis.fetch = real; });
    return { imagen: { url: 'https://mmg.whatsapp.net/x', directPath: '/x', mediaKey, mimetype: 'image/png' } };
  }
  const limpiar = [];
  try {
    await guardar(s, { cmd: 'ssola', diseno: { ...base, estilo: { ...base.estilo, sola } } });
    await guardar(s, { cmd: 'sigual', diseno: base });
    const libre = await usar('ssola', []), igual = await usar('sigual', []), conTexto = await usar('ssola', ['Hola']);
    assert.ok(await esRoja(libre, 0.75, 0.75)); assert.ok(!await esRoja(libre, 0.5, 0.25));
    assert.ok(await esRoja(igual, 0.5, 0.25)); assert.ok(!await esRoja(igual, 0.75, 0.75));
    assert.ok(!await esRoja(conTexto, 0.75, 0.75), 'con texto no se mueve');
  } finally { limpiar.reverse().forEach(f => f()); }
  const raro = Dibujo.normalizar({ estilo: { sola: { x: 'a', y: 1e9, w: -4, h: NaN } } }, Globo.FUENTES), k = Globos.cajaSola(raro.interior, raro.estilo.sola);
  assert.ok(k.x >= 0 && k.y >= 0 && k.x + k.w <= 1 && k.y + k.h <= 1 && k.w >= 0.05, JSON.stringify(k));
  assert.equal(Dibujo.normalizar({ estilo: { sola: 'x' } }, Globo.FUENTES).estilo.sola, null);
});
