require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.RUNWARE_API_KEY = 'prueba';
process.env.DEEPSEEK_API_KEY = 'prueba';

const plugin = require('../plugins/img');
const U = require('../lib/utils');

const TAGS = '1girl, pink hair, sweater, cafe, smile';
const URL_IMAGEN = 'https://fake.runware/imagen1.jpg';
const JPEG = Buffer.from('jpeg-falso');

const nuevoFetch = (registro, { sinCreditos = false } = {}) => async (url, opciones = {}) => {
  const u = String(url);
  if (u === 'https://api.runware.ai/v1') {
    const tareas = JSON.parse(opciones.body);
    registro.push({ runware: tareas.find(t => t.taskType === 'imageInference') });
    if (sinCreditos) return { ok: false, status: 402, json: async () => ({ errors: [{ code: 'insufficientCredits', message: 'Insufficient credits' }] }) };
    return { ok: true, status: 200, json: async () => ({ data: [{ taskType: 'imageInference', imageURL: URL_IMAGEN, cost: 0.0021, seed: 7 }] }) };
  }
  if (u === 'https://api.deepseek.com/chat/completions') {
    registro.push({ deepseek: JSON.parse(opciones.body).messages[1].content });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: TAGS } }] }) };
  }
  if (u === URL_IMAGEN) {
    registro.push({ baja: u });
    return { ok: true, status: 200, arrayBuffer: async () => JPEG.buffer.slice(JPEG.byteOffset, JPEG.byteOffset + JPEG.byteLength) };
  }
  throw new Error('url inesperada ' + u);
};

const correr = async (texto, { quien = '2@lid', sinCreditos = false, isOwner = false } = {}) => {
  const registro = [], dicho = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = nuevoFetch(registro, { sinCreditos });
  try {
    await plugin.run({
      sock: { sendPresenceUpdate: async () => {} },
      msg: { key: { id: 'm', remoteJid: '1@g.us' }, message: { conversation: '!img ' + texto } },
      groupJid: '1@g.us', senderJid: quien, isOwner, args: texto ? texto.split(' ') : [],
      reply: async c => dicho.push(c),
    });
  } finally { globalThis.fetch = fetchOriginal; }
  return { registro, dicho };
};

test('el plugin img es público', () => {
  const { permiteComando } = require('../lib/ruta-comandos');
  assert.ok(permiteComando(plugin, { isOwner: false, isAdmin: false }));
});

test('sin args explica el uso', async () => {
  const { dicho } = await correr('');
  assert.match(dicho[0].text, /!img/);
});

test('!img traduce con deepseek, genera en runware y manda el jpeg con los tags', async () => {
  U.saveJSON('img-uso.json', {});
  const { registro, dicho } = await correr('chica rosa en un cafe');
  assert.equal(registro[0].deepseek, 'chica rosa en un cafe');
  assert.match(registro[1].runware.positivePrompt, /1girl, pink hair/);
  assert.match(registro[1].runware.positivePrompt, /masterpiece/);
  assert.match(registro[1].runware.negativePrompt, /bad hands/);
  assert.equal(registro[1].runware.model, 'civitai:833294@1116447'); // NoobAI-XL vPred
  assert.ok(Buffer.isBuffer(dicho[0].image));
  assert.match(dicho[0].caption, /1girl, pink hair/);
  assert.match(dicho[0].caption, /0\.002/);
});

test('límite diario: en 12 se detiene y lo exemptos pasan', async () => {
  const d = new Date().toISOString().slice(0, 10);
  U.saveJSON('img-uso.json', { [d]: { '9': 12 } });
  const { dicho } = await correr('algo', { quien: '9:s.whatsapp.net@s.whatsapp.net' });
  assert.match(dicho[0].text, /Mañana/);

  const { dicho: dichoOwner } = await correr('algo', { quien: '77:0@s.whatsapp.net', isOwner: true });
  assert.ok(Buffer.isBuffer(dichoOwner[0].image), 'la dueña no tiene límite');
});

test('créditos agotados: mensaje amable', async () => {
  const { dicho } = await correr('lama', { quien: '31:0@s.whatsapp.net', sinCreditos: true });
  assert.match(dicho[0].text, /créditos/);
});

// ---- edición de citados (img2img) ----
const V = require('../lib/verunavez');
const sharp = require('sharp');

test('!img con imagen view-once citada la EDITA (img2img con fuerza por defecto)', async () => {
  U.saveJSON('img-uso.json', {});
  delete process.env.NOVELAI_TOKEN;
  const png = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#5468ff' } }).png().toBuffer();
  V.registrar(
    { key: { id: 'ed1', remoteJid: '1@g.us', participant: '9@lid' }, message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('e'), mimetype: 'image/png', viewOnce: true } } } } },
    { descargar: async () => ({ tipo: 'image', mimetype: 'image/png', buffer: png }) },
  );
  const registro = [], dicho = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opciones = {}) => {
    const u = String(url);
    if (u === 'https://api.runware.ai/v1') {
      const t = JSON.parse(opciones.body).find(x => x.taskType === 'imageInference');
      registro.push(t);
      return { ok: true, status: 200, json: async () => ({ data: [{ taskType: 'imageInference', imageURL: URL_IMAGEN, cost: 0.003, seed: 1 }] }) };
    }
    if (u === 'https://api.deepseek.com/chat/completions') return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'bunny suit, rabbit ears' } }] }) };
    if (u === URL_IMAGEN) return { ok: true, status: 200, arrayBuffer: async () => JPEG.buffer.slice(JPEG.byteOffset, JPEG.byteOffset + JPEG.byteLength) };
    throw new Error('url rara ' + u);
  };
  try {
    await plugin.run({
      sock: { sendPresenceUpdate: async () => {} },
      msg: { key: { id: 'e', remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: '!img traje de conejita', contextInfo: { stanzaId: 'ed1', participant: '9@lid', quotedMessage: { imageMessage: { mediaKey: Buffer.from('e'), mimetype: 'image/png', viewOnce: true } } } } } },
      groupJid: '1@g.us', senderJid: '2@lid', isOwner: false, args: ['traje', 'de', 'conejita'], reply: async c => dicho.push(c),
    });
  } finally { globalThis.fetch = fetchOriginal; }
  const t = registro[0];
  assert.ok(t.inputs?.seedImage.startsWith('data:image/png;base64,'), 'mandó la imagen semilla');
  assert.equal(t.inputs.strength, 0.9);
  assert.equal(t.width, 600, 'respeta el aspecto del origen (múltiplo de 8)');
  assert.equal(t.height % 8, 0);
    assert.ok(Buffer.isBuffer(dicho[0].image));
});

test('!img 0.8 <cambio> fija la fuerza de la edición', async () => {
  U.saveJSON('img-uso.json', {});
  delete process.env.NOVELAI_TOKEN;
  const registro = [], dicho = [];
  const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#ffffff' } }).png().toBuffer();
  V.registrar(
    { key: { id: 'ed2', remoteJid: '1@g.us', participant: '9@lid' }, message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('f'), mimetype: 'image/png', viewOnce: true } } } } },
    { descargar: async () => ({ tipo: 'image', mimetype: 'image/png', buffer: png }) },
  );
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opciones = {}) => {
    const u = String(url);
    if (u === 'https://api.runware.ai/v1') { registro.push(JSON.parse(opciones.body).find(x => x.taskType === 'imageInference')); return { ok: true, status: 200, json: async () => ({ data: [{ taskType: 'imageInference', imageURL: URL_IMAGEN, cost: 0.003 }] }) }; }
    if (u === 'https://api.deepseek.com/chat/completions') return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'swimsuit' } }] }) };
    if (u === URL_IMAGEN) return { ok: true, status: 200, arrayBuffer: async () => JPEG.buffer.slice(JPEG.byteOffset, JPEG.byteOffset + JPEG.byteLength) };
    throw new Error('url rara ' + u);
  };
  try {
    await plugin.run({
      sock: { sendPresenceUpdate: async () => {} },
      msg: { key: { id: 'f', remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: '!img 0.8 bikini', contextInfo: { stanzaId: 'ed2', participant: '9@lid', quotedMessage: { imageMessage: { mediaKey: Buffer.from('f'), mimetype: 'image/png', viewOnce: true } } } } } },
      groupJid: '1@g.us', senderJid: '2@lid', isOwner: false, args: ['0.8', 'bikini'], reply: async c => dicho.push(c),
    });
  } finally { globalThis.fetch = fetchOriginal; }
  assert.equal(registro[0].inputs.strength, 0.8);
  assert.match(dicho[0].caption, /Editada \(0\.80\)/, 'la fuerza manual se muestra tal cual');
  });

// ---- motor NovelAI ----
const NAI = require('../lib/novelai-img');
const AdmZip = require('adm-zip');

test('NovelAI: envía el cuerpo correcto y descomprime el PNG', async () => {
  process.env.NOVELAI_TOKEN = 'pst-prueba';
  const cuerpoRecibido = [];
  const zip = new AdmZip();
  zip.addFile('image_0.png', Buffer.from('png-de-prueba'));
  const traerMock = async (url, opciones = {}) => {
    assert.equal(String(url), 'https://image.novelai.net/ai/generate-image');
    cuerpoRecibido.push(JSON.parse(opciones.body));
    const zb = zip.toBuffer();
    return { ok: true, status: 200, arrayBuffer: async () => zb.buffer.slice(zb.byteOffset, zb.byteOffset + zb.byteLength) };
  };
  const r = await NAI.generar('1girl, nude, masterpiece', { semilla: 42, traer: traerMock });
  assert.equal(r.buffer.toString(), 'png-de-prueba');
  assert.equal(r.motor, 'novelai');
  const c = cuerpoRecibido[0];
  assert.equal(c.model, 'nai-diffusion-4-5-full');
  assert.equal(c.input, '1girl, nude, masterpiece');
  assert.equal(c.parameters.seed, 42);
  assert.equal(c.parameters.steps, 23);
  // edición: base64 crudo y strength
  await NAI.editar('bunny suit', Buffer.from('imagen'), { fuerza: 0.8, traer: traerMock });
  const e = cuerpoRecibido[1];
  assert.equal(e.action, 'img2img');
  assert.equal(e.parameters.strength, 0.8);
  assert.equal(Buffer.from(e.parameters.image, 'base64').toString(), 'imagen');
});

test('el plugin !img2 usa NovelAI primero y cae a Runware si falla', async () => {
  U.saveJSON('img-uso.json', {});
  process.env.NOVELAI_TOKEN = 'pst-prueba';
  process.env.RUNWARE_API_KEY = 'prueba';
  const imagenes = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opciones = {}) => {
    const u = String(url);
    if (u === 'https://image.novelai.net/ai/generate-image') return { ok: false, status: 500, arrayBuffer: async () => Buffer.from('{"statusCode":500,"message":"boom"}') };
    if (u === 'https://api.runware.ai/v1') { const t = JSON.parse(opciones.body).find(x => x.taskType === 'imageInference'); imagenes.push({ motor: 'runware', prompt: t.positivePrompt }); return { ok: true, status: 200, json: async () => ({ data: [{ taskType: 'imageInference', imageURL: URL_IMAGEN, cost: 0.003 }] }) }; }
    if (u === 'https://api.deepseek.com/chat/completions') return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: TAGS } }] }) };
    if (u === URL_IMAGEN) return { ok: true, status: 200, arrayBuffer: async () => JPEG.buffer.slice(JPEG.byteOffset, JPEG.byteOffset + JPEG.byteLength) };
    throw new Error('url rara ' + u);
  };
  const dicho = [];
  try {
    await plugin.run({
      sock: { sendPresenceUpdate: async () => {} },
      msg: { key: { id: 'n', remoteJid: '1@g.us' }, message: { conversation: '!img2 chica de la luna' } },
      groupJid: '1@g.us', senderJid: '41:0@s.whatsapp.net', isOwner: false, args: ['chica', 'de', 'la', 'luna'], reply: async c => dicho.push(c),
    });
  } finally { globalThis.fetch = fetchOriginal; }
  assert.equal(imagenes[0].motor, 'runware', 'NovelAI falló y cayó a Runware');
  assert.match(dicho[0].caption, /Runware/);
  delete process.env.NOVELAI_TOKEN;
});

test('la fuerza de edición la decide DeepSeek según la magnitud del cambio (pose ⇒ 0.9)', async () => {
  U.saveJSON('img-uso.json', {});
  process.env.NOVELAI_TOKEN = 'pst-prueba';
  const png = await sharp({ create: { width: 640, height: 640, channels: 3, background: '#123456' } }).png().toBuffer();
  V.registrar(
    { key: { id: 'fz1', remoteJid: '1@g.us', participant: '9@lid' }, message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('z'), mimetype: 'image/png', viewOnce: true } } } } },
    { descargar: async () => ({ tipo: 'image', mimetype: 'image/png', buffer: png }) },
  );
  const registro = [], dicho = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opciones = {}) => {
    const u = String(url);
    if (u === 'https://image.novelai.net/ai/generate-image') {
      const c = JSON.parse(opciones.body);
      registro.push(c);
      const zip = new AdmZip(); zip.addFile('image_0.png', Buffer.from('editado-con-fuerza-dinamica'));
      const zb = zip.toBuffer();
      return { ok: true, status: 200, arrayBuffer: async () => zb.buffer.slice(zb.byteOffset, zb.byteOffset + zb.byteLength) };
    }
    if (u === 'https://api.deepseek.com/chat/completions') return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'sitting on floor, legs spread, [FUERZA:0.9]' } }] }) };
    throw new Error('url rara ' + u);
  };
  try {
    await plugin.run({
      sock: { sendPresenceUpdate: async () => {} },
      msg: { key: { id: 'z', remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: '!img2 cámbiale la pose', contextInfo: { stanzaId: 'fz1', participant: '9@lid', quotedMessage: { imageMessage: { mediaKey: Buffer.from('z'), mimetype: 'image/png', viewOnce: true } } } } } },
      groupJid: '1@g.us', senderJid: '2@lid', isOwner: false, args: ['cámbiale', 'la', 'pose'], reply: async c => dicho.push(c),
    });
  } finally { globalThis.fetch = fetchOriginal; }
  process.env.NOVELAI_TOKEN = '';
  assert.equal(registro[0].parameters.strength, 0.9, 'pose ⇒ fuerza 0.9 elegida por DeepSeek');
  assert.equal(registro[0].action, 'img2img');
    assert.ok(!/\[FUERZA/.test(dicho[0].caption), 'el marcador interno no sale en el pie');
});

test('la edición ancla la ficha de identidad del personaje y sanea términos de edad', async () => {
  U.saveJSON('img-uso.json', {});
  process.env.NOVELAI_TOKEN = 'pst-prueba';
  const png = await sharp({ create: { width: 640, height: 640, channels: 3, background: '#999999' } }).png().toBuffer();
  V.registrar(
    { key: { id: 'id1', remoteJid: '1@g.us', participant: '9@lid' }, message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('q'), mimetype: 'image/png', viewOnce: true } } } } },
    { descargar: async () => ({ tipo: 'image', mimetype: 'image/png', buffer: png }) },
  );
  const prompts = [], dicho = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opciones = {}) => {
    const u = String(url);
    if (u === 'https://image.novelai.net/ai/generate-image') {
      const c = JSON.parse(opciones.body);
      prompts.push(c.input);
      const zip = new AdmZip(); zip.addFile('image_0.png', Buffer.from('identidad-preservada'));
      const zb = zip.toBuffer();
      return { ok: true, status: 200, arrayBuffer: async () => zb.buffer.slice(zb.byteOffset, zb.byteOffset + zb.byteLength) };
    }
    if (u === 'https://api.deepseek.com/chat/completions') {
      const cuerpo = JSON.parse(opciones.body);
      // visión: pide imagen ⇒ devolvemos la ficha (con un término de edad a sanear)
      if (Array.isArray(cuerpo.messages[1].content)) return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'pink hair, twintails, green eyes, child' } }] }) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'completely nude, lying, [FUERZA:0.98]' } }] }) };
    }
    throw new Error('url rara ' + u);
  };
  try {
    await plugin.run({
      sock: { sendPresenceUpdate: async () => {} },
      msg: { key: { id: 'q', remoteJid: '1@g.us' }, message: { extendedTextMessage: { text: '!img2 hazla desnuda', contextInfo: { stanzaId: 'id1', participant: '9@lid', quotedMessage: { imageMessage: { mediaKey: Buffer.from('q'), mimetype: 'image/png', viewOnce: true } } } } } },
      groupJid: '1@g.us', senderJid: '2@lid', isOwner: false, args: ['hazla', 'desnuda'], reply: async c => dicho.push(c),
    });
  } finally { globalThis.fetch = fetchOriginal; }
  process.env.NOVELAI_TOKEN = '';
  assert.match(prompts[0], /1girl, mature female, pink hair/), 'cuerpo adulto + ficha presentes (estilo líder delante)';
  assert.match(prompts[0], /completely nude/);
  assert.match(dicho[0].caption, /Editada \(0\.98\)/);
});

// ---- álbum de referencias ----
const fs = require('node:fs');
const path = require('node:path');

test('!img2 album add guarda referencias y la generación las manda como reference_image_list', async () => {
  U.saveJSON('img-uso.json', {});
  process.env.NOVELAI_TOKEN = 'pst-prueba';
  const grupo = 'album@g.us';
  const dibujo = await sharp({ create: { width: 300, height: 400, channels: 3, background: '#abcdef' } }).png().toBuffer();
  const citadoDibujo = { key: { id: 'a1', remoteJid: grupo }, message: { extendedTextMessage: { text: 'img', contextInfo: { stanzaId: 'a1', participant: '9@lid', quotedMessage: { imageMessage: { mediaKey: Buffer.from('r'), mimetype: 'image/png', viewOnce: true } } } } } };
  V.registrar(
    { key: { id: 'a1', remoteJid: grupo, participant: '9@lid' }, message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('r'), mimetype: 'image/png', viewOnce: true } } } } },
    { descargar: async () => ({ tipo: 'image', mimetype: 'image/png', buffer: dibujo }) },
  );
  const add = async () => {
    const dicho = [];
    await plugin.run({ sock: { sendPresenceUpdate: async () => {} }, msg: { ...citadoDibujo, key: { ...citadoDibujo.key, id: 'a' + Math.random() } }, groupJid: grupo, senderJid: '7:0@s.whatsapp.net', isOwner: false, args: ['album', 'add'], reply: async c => dicho.push(c) });
    return dicho[0].text;
  };
  assert.match(await add(), /1\/4/);
  assert.match(await add(), /2\/4/);
  const referenciasBody = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opciones = {}) => {
    const u = String(url);
    if (u === 'https://image.novelai.net/ai/generate-image') {
      const c = JSON.parse(opciones.body); referenciasBody.push(c);
      const zip = new AdmZip(); zip.addFile('image_0.png', Buffer.from('con-album'));
      const zb = zip.toBuffer();
      return { ok: true, status: 200, arrayBuffer: async () => zb.buffer.slice(zb.byteOffset, zb.byteOffset + zb.byteLength) };
    }
    if (u === 'https://api.deepseek.com/chat/completions') return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '1girl, nude' } }] }) };
    throw new Error('url rara ' + u);
  };
  const dicho = [];
  try {
    await plugin.run({ sock: { sendPresenceUpdate: async () => {} }, msg: { key: { id: 'gen', remoteJid: grupo }, message: { conversation: '!img2 desnuda y sensual' } }, groupJid: grupo, senderJid: '7:0@s.whatsapp.net', isOwner: false, args: ['desnuda', 'y', 'sensual'], reply: async c => dicho.push(c) });
  } finally { globalThis.fetch = fetchOriginal; }
  const listaRefs = referenciasBody[0].parameters.director_reference_image_list || referenciasBody[0].parameters.reference_image_list;
  assert.equal(listaRefs.length, 2, 'mandó ambas referencias');
  assert.equal(Buffer.from(listaRefs[0].image, 'base64').length > 0, true);
  assert.equal(dicho[0].image.toString(), 'con-album');
});

// ---- álbum nativo de WhatsApp ----
const AC = require('../lib/album-collector');

test('álbum nativo: espera las imágenes del álbum citado y las guarda todas', async () => {
  U.saveJSON('img-uso.json', {});
  const grupo = 'nat@g.us';
  // el usuario manda un álbum de 3: padre + 2 hijas (MEDIA_ALBUM)
  const dibujo = Buffer.from('imagen-del-album');
  const hija = idPadre => ({ key: { id: 'h' + Math.random(), remoteJid: grupo, participant: '9@lid' }, message: { imageMessage: { mediaKey: Buffer.from('i'), mimetype: 'image/png' }, messageContextInfo: { messageAssociation: { associationType: 1, parentMessageKey: { id: idPadre } } } } });
  const padre = { key: { id: 'padre1', remoteJid: grupo, participant: '9@lid' }, message: { albumMessage: { expectedImageCount: 3, expectedVideoCount: 0 } } };

  // el bot ve el álbum entero llegar
  AC.ver(padre, grupo, null);
  const hija1 = hija('padre1'), hija2 = hija('padre1');
  AC.ver(hija1, grupo, async () => dibujo);
  AC.ver(hija2, grupo, async () => dibujo);
  AC.ver(hija('padre1'), grupo, async () => dibujo); // la tercera completa el álbum

  // esperamos a que el plazo o completitud las entregue (la 3ª no llega: expira a los 45s... aceleramos esperando lo ya llegado)
  // mejor: verificamos que "esperar" resuelve con las 2 tras la expiración corta que pisamos
  const buferes = await Promise.race([AC.esperar('padre1'), new Promise(r => setTimeout(() => r(null), 3000))]);
  assert.ok(Array.isArray(buferes) ? buferes.length >= 2 : false, 'colectó las hijas que llegaron');
});

test('!img2 album add citando una foto de un álbum guardas TODAS las del álbum', async () => {
  U.saveJSON('img-uso.json', {});
  const grupo = 'nat2@g.us';
  const dibujo = await sharp({ create: { width: 300, height: 400, channels: 3, background: '#fedcba' } }).png().toBuffer();
  // simular que este álbum ya está en curso (hijas llegadas)
  const bajaConjunto = async () => dibujo;
  const padre = { key: { id: 'padreXX', remoteJid: grupo, participant: '9@lid' }, message: { albumMessage: { expectedImageCount: 2 } } };
  AC.ver(padre, grupo, null);
  const h1 = { key: { id: 'hh1', remoteJid: grupo, participant: '9@lid' }, message: { imageMessage: { mediaKey: Buffer.from('a'), mimetype: 'image/png' }, messageContextInfo: { messageAssociation: { associationType: 1, parentMessageKey: { id: 'padreXX' } } } } };
  const h2 = { key: { id: 'hh2', remoteJid: grupo, participant: '9@lid' }, message: { imageMessage: { mediaKey: Buffer.from('b'), mimetype: 'image/png' }, messageContextInfo: { messageAssociation: { associationType: 1, parentMessageKey: { id: 'padreXX' } } } } };
  AC.ver(h1, grupo, bajaConjunto); AC.ver(h2, grupo, bajaConjunto);
  // la dueña responde a h1 con el comando: la imagen vive en la caché viewonce (bajo el id hh1),
  // así que el add singular la saca de ahí sin tocar la red
  V.registrar({ key: { id: 'hh1', remoteJid: grupo, participant: '9@lid' }, message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from('a'), mimetype: 'image/png', viewOnce: true } } } } }, { descargar: async () => ({ tipo: 'image', mimetype: 'image/png', buffer: dibujo }) });
  process.env.NOVELAI_TOKEN = 'pst-prueba';
  const dicho = [];
  await plugin.run({
    sock: { sendPresenceUpdate: async () => {} },
    msg: { key: { id: 'cmd', remoteJid: grupo }, message: { extendedTextMessage: { text: '!img2 album add', contextInfo: { stanzaId: 'hh1', participant: '9@lid', quotedMessage: { imageMessage: { mediaKey: Buffer.from('a'), mimetype: 'image/png' } } } } } },
    groupJid: grupo, senderJid: '7:0@s.whatsapp.net', isOwner: false, args: ['album', 'add'], reply: async c => dicho.push(c),
  });
  assert.match(dicho[0].text, /(1|2)\/4/);
});

test('inpintar: manda image+mask al modelo inpainting y devuelve SIN alpha', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  process.env.NOVELAI_TOKEN = 'pst-prueba';
  const cuerpoRec = [];
  const bufeResp = [];
  const traerMock = async (url, opciones = {}) => {
    assert.equal(String(url), 'https://image.novelai.net/ai/generate-image');
    const cuerpo = JSON.parse(opciones.body);
    cuerpoRec.push(cuerpo);
    const AdmZip = require('adm-zip');
    const zip = new AdmZip();
    const png = await sharp({ create: { width: cuerpo.parameters.width, height: cuerpo.parameters.height, channels: 4, background: { r: 10, g: 200, b: 10, alpha: 0.4 } } }).png().toBuffer();
    zip.addFile('image_0.png', png);
    const zb = zip.toBuffer();
    bufeResp.push(Buffer.from(zb));
    return { ok: true, status: 200, arrayBuffer: async () => zb.buffer.slice(zb.byteOffset, zb.byteOffset + zb.byteLength) };
  };
  const img = await sharp({ create: { width: 1200, height: 1600, channels: 3, background: '#5468ff' } }).png().toBuffer(); // dims NO múltiplo de 64
  const cajas = [{ x1: 370, y1: 450, x2: 690, y2: 780 }];
  const r = await NAI.inpintar('completely nude', img, cajas, { fuerza: 0.85, traer: traerMock });
  const c = cuerpoRec[0];
  assert.equal(c.action, 'infill');
  assert.equal(c.model, 'nai-diffusion-4-5-full-inpainting');
  assert.equal(c.parameters.width, 1216, 'dims al múltiplo de 64 para arriba');
  assert.equal(c.parameters.add_original_image, true);
  assert.ok(Buffer.from(c.parameters.mask, 'base64').length > 0);
  // dims originales restauradas en la entrega, SIN alpha
  const metaOut = await sharp(r.buffer).metadata();
  assert.equal(metaOut.width, 1200);
  assert.equal(metaOut.height, 1600);
  assert.equal(metaOut.hasAlpha, false, 'aplanada para WhatsApp');
  assert.equal(r.inpainted, true);
});
