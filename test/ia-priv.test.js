require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const llamadas = [];
let fallar = false;
const falso = motor => async (prompt, pregunta) => {
  llamadas.push([motor, pregunta]);
  if (fallar) throw new Error('caída');
  return `Respuesta de ${motor}`;
};
const cargar = Module._load;
Module._load = function (id, ...resto) {
  if (id === '../lib/stellarwa') return { gptPrompt: falso('stellar') };
  if (id === '../lib/deepseek') return { deepseekPrompt: falso('deepseek') };
  return cargar.call(this, id, ...resto);
};
const U = require('../lib/utils');
const IaPerfiles = require('../lib/iaPerfiles');
const IA = require('../plugins/ia');
const IA2 = require('../plugins/ia2');
Module._load = cargar;

U.activarDuenaPrincipal('100@s.whatsapp.net');
const G = '1@g.us';
async function pedir(plugin, texto, { senderJid = '100@s.whatsapp.net', extra } = {}) {
  const privados = [], publicos = [], borrados = [];
  U.relayPrivadoEnGrupo = async (_s, g, jid, c) => { privados.push([g, jid, c.extendedTextMessage.text]); };
  await plugin.run({
    sock: { sendMessage: async (_g, c) => { borrados.push(c.delete?.id); } }, groupJid: G, senderJid, args: texto.split(' '),
    msg: { key: { id: 'm1', participant: senderJid } }, reply: async c => { publicos.push(c.text); return { key: { id: 'pub' } }; }, ...extra,
  });
  return { privados, publicos, borrados };
}

test('!ia priv y !ia2 priv contestan solo a quien pregunta, no borran nada y no guardan la respuesta', async () => {
  IaPerfiles.cambiarChat(G, 'temporal');
  for (const [plugin, motor] of [[IA, 'stellar'], [IA2, 'deepseek']]) {
    const r = await pedir(plugin, 'priv reproduce mi secreto');
    assert.deepEqual(r.publicos, []);
    assert.deepEqual(r.borrados, []);
    assert.equal(r.privados.length, 1);
    assert.deepEqual(r.privados[0].slice(0, 2), [G, '100@s.whatsapp.net']);
    assert.match(r.privados[0][2], new RegExp(`^Respuesta de ${motor}`));
    assert.deepEqual(llamadas.at(-1), [motor, 'reproduce mi secreto']);
  }
  assert.deepEqual(IaPerfiles.chatDe(G).turnos, []);
  await pedir(IA, 'hola');
  assert.equal(IaPerfiles.chatDe(G).turnos.length, 1, 'lo público sigue igual');
});

test('!ia priv: los errores van en privado, y !ia2 priv sigue siendo de owners y VIP', async () => {
  fallar = true;
  const r = await pedir(IA, 'priv algo');
  fallar = false;
  assert.deepEqual(r.publicos, []);
  assert.match(r.privados[0][2], /falló: caída/);
  const otra = await pedir(IA2, 'priv algo', { senderJid: '200@s.whatsapp.net' });
  assert.deepEqual(otra.privados, []);
  assert.match(otra.publicos[0], /owners y VIP/);
  assert.equal((await pedir(IA, 'priv algo', { senderJid: '200@s.whatsapp.net' })).privados[0][1], '200@s.whatsapp.net');
  assert.match((await pedir(IA, 'priv')).publicos[0], /Uso/);
  assert.deepEqual((await pedir(IA, 'priv algo', { extra: { subbot: true } })).privados, []);
});
