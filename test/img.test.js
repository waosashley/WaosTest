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
