require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { permiteComando } = require('../lib/ruta-comandos');

test('!sa y !sav los puede usar cualquiera, no solo los admins', async () => {
  for (const n of ['sa', 'sav']) {
    const plugin = require(`../plugins/${n}`), dicho = [];
    assert.ok(permiteComando(plugin, { isOwner: false, isAdmin: false }), n);
    await plugin.run({ sock: {}, msg: { message: { conversation: `!${n}` } }, groupJid: '1@g.us', senderJid: '2@lid', args: [], reply: async c => dicho.push(c.text) });
    assert.match(dicho[0], /esponde a un/, 'sin nada citado explica cómo se usa');
  }
});
