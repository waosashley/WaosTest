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

test('se descarga lo de una sola vista de cualquiera', () => {
  assert.deepEqual(llega('a', '222@lid'), [true, 1]);
  assert.deepEqual(llega('b', '9@lid', { viewOnceMessageV2: { message: foto({ viewOnce: false }) } }, { participantAlt: '111@s.whatsapp.net' }), [true, 1]);
  assert.deepEqual(llega('otra', '333@lid'), [true, 1], 'cualquier persona');
  assert.deepEqual(llega('normal', '222@lid', foto({ viewOnce: false })), [false, 0]);
  assert.deepEqual(llega('vacia', '222@lid', foto({ mediaKey: null })), [false, 0]);
  assert.deepEqual(llega('bot', '222@lid', foto(), { fromMe: true }), [false, 0]);
});

test('!view: abierto a todos, cita a quien cites; guarda las últimas 50', async () => {
  llega('v0', '222@lid');
  assert.equal((await view('v0')).image.toString(), 'v0');
  assert.equal((await view('v0', { quien: '333@lid', autor: '444@lid' })).image.toString(), 'v0', 'otra persona abre lo de otra');
  for (let i = 1; i <= 5; i++) llega(`v${i}`, '222@lid');
  assert.equal((await view('v0')).image.toString(), 'v0', 'ahora caben 50, sigue viva');
  assert.equal((await view('v5')).image.toString(), 'v5');
});

test('en el subbot igual: se guarda lo recibido de cualquiera', () => {
  const suya = ['111:4@s.whatsapp.net', '222:4@lid'];
  assert.deepEqual(llega('s1', '222@lid', foto(), {}, suya), [true, 1]);
  assert.deepEqual(llega('s2', '333@lid', foto(), {}, suya), [true, 1], 'lo que le mandan otras personas');
  assert.deepEqual(llega('s3', '333@lid', foto(), { fromMe: true }, ['333:4@lid']), [false, 0]);
});
const fs = require('node:fs');
const path = require('node:path');

test('persiste en disco: sobrevive el reinicio del bot (índice vacío)', async () => {
  llega('disco1', '222@lid');
  const dicho = [];
  await plugin.run({ msg: { message: { extendedTextMessage: { text: '!view', contextInfo: { stanzaId: 'disco1' } } } }, senderJid: '222@lid', reply: async c => dicho.push(c) });
  assert.equal(dicho[0].image.toString(), 'disco1');

  V.reiniciarIndice(); // simulamos reinicio: la memoria se pierde, el disco queda
  const dicho2 = [];
  await plugin.run({ msg: { message: { extendedTextMessage: { text: '!view', contextInfo: { stanzaId: 'disco1' } } } }, senderJid: '222@lid', reply: async c => dicho2.push(c) });
  assert.equal(dicho2[0].image.toString(), 'disco1', 'recuperado del disco');
});

test('si la descarga falló al llegar, la reintenta cuando alguien la pide', async () => {
  let intentos = 0;
  V.registrar(
    { key: { id: 'falla1', remoteJid: '5@g.us', participant: '222@lid' }, message: foto() },
    { descargar: async () => (++intentos === 1 ? null : { tipo: 'image', mimetype: 'image/jpeg', buffer: Buffer.from('ya-salio') }) },
  );
  const dicho = [];
  await plugin.run({ msg: { message: { extendedTextMessage: { text: '!view', contextInfo: { stanzaId: 'falla1' } } } }, senderJid: '222@lid', reply: async c => dicho.push(c) });
  assert.equal(intentos, 2);
  assert.equal(dicho[0].image.toString(), 'ya-salio', 'el reintento en línea funcionó');
});

test('el barrido borra del disco lo que ya cumplió sus 24 horas', () => {
  const carpeta = path.join(process.env.BOT_DATA_DIR, 'viewonce');
  const viejo = path.join(carpeta, 'viejo.bin');
  fs.writeFileSync(viejo, 'x');
  const pasado = Date.now() - 25 * 60 * 60 * 1000;
  fs.utimesSync(viejo, pasado / 1000, pasado / 1000);
  const reciente = path.join(carpeta, 'reciente.bin');
  fs.writeFileSync(reciente, 'x');
  V.barrer(Date.now());
  assert.equal(fs.existsSync(viejo), false, 'el viejo se borró');
  assert.equal(fs.existsSync(reciente), true, 'el reciente queda');
  fs.rmSync(reciente, { force: true });
});
