require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { generateWAMessageContent, proto } = require('@whiskeysockets/baileys');
const sharp = require('sharp');
const EncuestaImg = require('../lib/encuestaimg');

const FOTOS = ['#f00', '#0f0'].map(background => sharp({ create: { width: 20, height: 10, channels: 3, background } }).jpeg().toBuffer());

test('la encuesta lleva la huella de cada foto y las fotos van enlazadas a ella', async () => {
  const [a, b] = await Promise.all(FOTOS), enviados = [];
  let fallos = 1;
  const sock = { sendMessage: async (j, c) => { if (c.image === b && fallos-- > 0) throw new Error('corte'); enviados.push([j, c]); return { key: { id: 'enc' } }; } };
  assert.equal(await EncuestaImg.enviar(sock, 'g@g.us', { pregunta: '¿Cuál?', opciones: [{ nombre: 'A', foto: a }, { nombre: 'B', foto: b }] }), 0, 'si falla una vez, se repite');
  const [[jid, encuesta], ...fotos] = enviados;
  assert.equal(jid, 'g@g.us');
  assert.deepEqual(encuesta.poll.optionImageHashes, [a, b].map(f => createHash('sha256').update(f).digest()));
  assert.deepEqual(new Set(fotos.map(([, c]) => c.image)), new Set([a, b]));
  assert.ok(fotos.every(([, c]) => c.association.type === 'MEDIA_POLL' && c.association.parent.id === 'enc'));
  const m = (await generateWAMessageContent(encuesta, {})).pollCreationMessageV3;
  assert.equal(m.pollContentType, proto.Message.PollContentType.IMAGE);
  fallos = 9;
  assert.equal(await EncuestaImg.enviar(sock, 'g@g.us', { pregunta: '¿Cuál?', opciones: [{ nombre: 'A', foto: a }, { nombre: 'B', foto: b }] }), 1);
});

test('las fotos de los personajes existen y las subidas pierden sus datos', async () => {
  for (const i of EncuestaImg.PERSONAJES.keys()) assert.equal((await sharp(await EncuestaImg.personaje(i)).metadata()).format, 'jpeg');
  assert.equal(EncuestaImg.personaje(7), null);
  const con = await sharp(await FOTOS[0]).withExif({ IFD0: { Copyright: 'secreto' } }).jpeg().toBuffer();
  assert.ok((await sharp(con).metadata()).exif);
  assert.equal((await sharp(await EncuestaImg.prepararFoto(con)).metadata()).exif, undefined);
  await assert.rejects(EncuestaImg.prepararFoto(Buffer.from('no soy una foto')));
});
