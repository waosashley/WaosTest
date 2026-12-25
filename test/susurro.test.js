require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../lib/utils');
const susurro = require('../plugins/susurro');

U.activarDuenaPrincipal('100@s.whatsapp.net');
const G = '1@g.us';
const participants = [
  { id: '9001@lid', phoneNumber: '5215512345678@s.whatsapp.net' }, // México, como lo guarda WhatsApp
  { id: '9002@lid', phoneNumber: '525587654321@s.whatsapp.net' }, // México sin el 1
  { id: '9003@lid', phoneNumber: '51999888777@s.whatsapp.net' },
];
async function enviar(texto, mencion) {
  const enviados = [], avisos = [];
  U.relayPrivadoEnGrupo = async (_s, _g, jid, c) => { enviados.push([jid, c.extendedTextMessage.text]); };
  await susurro.run({
    sock: { groupMetadata: async () => ({ participants }), sendMessage: async () => {} }, groupJid: G, senderJid: '100@s.whatsapp.net', commandText: `!susurro ${texto}`,
    msg: { key: { id: 'x' }, message: { extendedTextMessage: { contextInfo: { mentionedJid: mencion ? [mencion] : [] } } } }, reply: async c => avisos.push(c.text),
  });
  return enviados[0] || avisos[0];
}

test('!susurro llega a los números de México con o sin el 1, mencionados o escritos', async () => {
  for (const n of ['525512345678', '5215512345678']) {
    assert.deepEqual(await enviar(`@${n} hola`, `${n}@s.whatsapp.net`), ['9001@lid', 'hola']);
    assert.deepEqual(await enviar(`@${n} hola`), ['9001@lid', 'hola']);
    assert.deepEqual(await enviar(`@+${n} hola`), ['9001@lid', 'hola']);
  }
  assert.deepEqual(await enviar('@5215587654321 hola'), ['9002@lid', 'hola']);
});

test('!susurro: los demás siguen igual y un número de fuera no recibe nada', async () => {
  assert.deepEqual(await enviar('@51999888777 hola', '9003@lid'), ['9003@lid', 'hola']);
  assert.deepEqual(await enviar('@51999888777 hola'), ['9003@lid', 'hola']);
  assert.match(await enviar('@525500000000 hola'), /no está en el grupo/);
  assert.match(await enviar('@9001 hola'), /^Uso/);
});

test('el buscador de !administracion encuentra esos números con o sin el 1', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'panel', 'administracion.html'), 'utf8');
  const linea = html.split('\n').find(l => l.startsWith('const visibles='));
  const buscar = q => new Function('D', 'q', `const fil='',FIL=[['','',()=>true]],plain=s=>s.toLowerCase();${linea}return visibles().map(m=>m.n)`)({ miembros: [{ n: 'Ana', num: '5215512345678', a: 0 }, { n: 'Beto', num: '51999888777', a: 0 }, { n: 'Sin', num: '', a: 0 }] }, q);
  for (const q of ['525512345678', '+52 55 1234 5678', '+52 1 55 1234 5678', '5255', '345678', 'ana', '+52']) assert.deepEqual(buscar(q), ['Ana'], q);
  assert.deepEqual(buscar('51999'), ['Beto']);
  assert.equal(buscar('').length, 3);
});
