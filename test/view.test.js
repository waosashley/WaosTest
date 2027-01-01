require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../lib/utils');
const V = require('../lib/verunavez');
const plugin = require('../plugins/view');

U.activarDuenaPrincipal('111@s.whatsapp.net', '222@lid');
const foto = (extra = {}) => ({ imageMessage: { mediaKey: Buffer.from('k'), mimetype: 'image/jpeg', viewOnce: true, ...extra } });
const llega = (id, participant, message = foto(), key = {}, yo) => {
  let bajadas = 0;
  const si = V.registrar({ key: { id, remoteJid: '5@g.us', participant, ...key }, message }, { yo, descargar: async v => { bajadas++; return { tipo: v.tipo, mimetype: v.media.mimetype, buffer: Buffer.from(id) }; } });
  return [si, bajadas];
};
const view = async (id, { quien = '222@lid', autor = '222@lid' } = {}) => {
  const dicho = [];
  await plugin.run({ msg: { message: { extendedTextMessage: { text: '!view', contextInfo: { stanzaId: id, participant: autor } } } }, senderJid: quien, senderPn: null, reply: async c => dicho.push(c) });
  return dicho[0];
};

test('solo se descarga lo de una sola vista de la dueña principal', () => {
  assert.deepEqual(llega('a', '222@lid'), [true, 1]);
  assert.deepEqual(llega('b', '9@lid', { viewOnceMessageV2: { message: foto({ viewOnce: false }) } }, { participantAlt: '111@s.whatsapp.net' }), [true, 1]);
  assert.deepEqual(llega('otra', '333@lid'), [false, 0], 'otra persona');
  assert.deepEqual(llega('normal', '222@lid', foto({ viewOnce: false })), [false, 0]);
  assert.deepEqual(llega('vacia', '222@lid', foto({ mediaKey: null })), [false, 0]);
  assert.deepEqual(llega('bot', '222@lid', foto(), { fromMe: true }), [false, 0]);
});

test('!view: solo la dueña principal y solo lo suyo; recuerda las 5 últimas', async () => {
  llega('v0', '222@lid');
  assert.equal((await view('v0')).image.toString(), 'v0');
  assert.equal(await view('v0', { quien: '333@lid' }), undefined, 'otra persona no recibe ni respuesta');
  assert.match((await view('x', { autor: '333@lid' })).text, /tus propios mensajes/);
  for (let i = 1; i <= 5; i++) llega(`v${i}`, '222@lid');
  assert.match((await view('v0')).text, /No la tengo/);
  assert.equal((await view('v5')).image.toString(), 'v5');
});

test('en el subbot, solo lo que la dueña principal manda desde su propia cuenta', () => {
  const suya = ['111:4@s.whatsapp.net', '222:4@lid'];
  assert.deepEqual(llega('s1', '222@lid', foto(), { fromMe: true }, suya), [true, 1]);
  assert.deepEqual(llega('s2', '333@lid', foto(), {}, suya), [false, 0], 'lo que le mandan otras personas');
  assert.deepEqual(llega('s3', '333@lid', foto(), { fromMe: true }, ['333:4@lid']), [false, 0], 'subbot de otra cuenta');
});
