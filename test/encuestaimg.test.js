require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { generateWAMessageContent, proto } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const plugin = require('../plugins/encuestaimg');

U.activarDuenaPrincipal('100@s.whatsapp.net');
const usar = async senderJid => {
  const enviados = [], textos = [];
  await plugin.run({ sock: { sendMessage: async (_, c) => { enviados.push(c); return { key: { id: 'enc' } }; } }, msg: {}, groupJid: 'g@g.us', senderJid, args: [], reply: async m => textos.push(m.text) });
  return { enviados, textos };
};

test('!encuestaimg manda la encuesta y una foto enlazada por opción, solo para owners', async () => {
  const { enviados: [encuesta, ...fotos], textos } = await usar('100@s.whatsapp.net');
  assert.deepEqual(textos, []);
  assert.equal(fotos.length, encuesta.poll.values.length);
  fotos.forEach((f, i) => {
    assert.deepEqual(f.association, { type: 'MEDIA_POLL', parent: { id: 'enc' } });
    assert.deepEqual(encuesta.poll.optionImageHashes[i], createHash('sha256').update(f.image).digest());
  });
  const m = (await generateWAMessageContent(encuesta, {})).pollCreationMessageV3;
  assert.equal(m.pollContentType, proto.Message.PollContentType.IMAGE);
  assert.equal(new Set(m.options.map(o => o.optionHash)).size, 4);
  const otra = await usar('200@s.whatsapp.net');
  assert.deepEqual(otra.enviados, []);
  assert.match(otra.textos[0], /solo para la dueña/);
});
