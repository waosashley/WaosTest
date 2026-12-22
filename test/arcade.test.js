const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('el diagnóstico de tamaño solo genera tarjetas acotadas para owners', async () => {
  const module = { exports: {} };
  const generados = [];
  const avisos = [];
  const juegos = { GAMES: {}, PACKS: {}, ALIASES: {} };
  const utils = { getPrefix: () => '!', isBotOwner: jid => jid === 'dueña' };
  const enviarHtml = async (_, jid, html) => generados.push(html);
  vm.runInNewContext(fs.readFileSync(require.resolve('../plugins/arcade'), 'utf8'), {
    module, require: id => {
      if (id === '@qadeer-xtech/rich/games') return juegos;
      if (id === '../lib/utils') return utils;
      if (id === '../lib/enviar-html') return { enviarHtml };
      if (id === '../lib/test-tamano') return kb => kb;
      return {};
    },
  });
  const run = (pedido, senderJid) => module.exports.run({
    args: [pedido], senderJid, groupJid: 'grupo@g.us',
    sock: { sendMessage: async (_, content) => avisos.push(content.text) },
  });
  await run('tam50', 'invitado');
  await run('tam401', 'dueña');
  await run('tam50extra', 'dueña');
  await run('tam400', 'dueña');
  assert.deepEqual(generados, [400]);
  assert.match(avisos[0], /solo para owners/);
  assert.match(avisos[1], /400 KiB/);
});
