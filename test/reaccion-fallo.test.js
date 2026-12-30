const test = require('node:test');
const assert = require('node:assert/strict');
const { seguimiento } = require('../lib/reaccion');

test('un comando que revienta avisa por escrito una sola vez, también si es silencioso', async () => {
  for (const silencioso of [false, true]) {
    const textos = [];
    const sock = { sendMessage: async (_, m) => { if (m.text) textos.push(m.text); } };
    const seg = seguimiento(sock, 'g', {}, silencioso);
    await seg.avisar('play');
    await seg.avisar('play');
    await seg.terminar(true);
    assert.equal(textos.length, 1);
    assert.match(textos[0], /^❌ Algo falló con \*play\*/);

    const otro = seguimiento(sock, 'g', {}, silencioso);
    otro.marcarFallo('❌ Ya lo dije yo');
    await otro.avisar('play');
    await otro.terminar(true);
    assert.equal(textos.length, 1, 'si el comando ya explicó el fallo no se repite');
  }
});
