require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const U = require('../lib/utils');
const Llamadas = require('../lib/llamadas');
const plugin = require('../plugins/playcall');

const Estado = { Active: 'active', Ended: 'ended' };
// Imitación de baileys-voip: guion(llamada, player) decide qué hace la otra persona
function voipFalso(guion) {
  const log = [];
  class Llamada extends EventEmitter {
    status = 'offering'; state = {};
    acabar(endReason) { if (this.status === 'ended') return; this.status = 'ended'; this.state = { endReason }; log.push('fin'); this.emit('ended'); }
    contestar() { this.status = 'active'; this.emit('active'); }
    async hangup() { log.push('colgar'); this.acabar({ by: 'local' }); }
    subscribe() { log.push('suscrito'); }
  }
  return {
    log, CallStatus: Estado, AudioPlayerStatus: { Idle: 'idle' },
    createAudioResource: ruta => ({ ruta, playbackDuration: 1000 }),
    createAudioPlayer: () => Object.assign(new EventEmitter(), { play(r) { log.push(`suena ${r.ruta}`); setImmediate(() => guion.alSonar?.(this)); }, stop() {} }),
    createCallManager: () => Object.assign(new EventEmitter(), {
      async place(jid) { log.push(`llama ${jid}`); const l = new Llamada(); setImmediate(() => guion.alLlamar?.(l)); guion.llamada = l; return l; },
      destroy() { log.push('desmontado'); },
    }),
  };
}
const llamar = (guion, extra = {}, opciones = {}) => {
  const voip = voipFalso(guion);
  return Llamadas.llamarConAudio({ sock: {}, jid: 'a@lid', archivo: 'x.mp3', ...extra }, { voip, colaMs: 1, timbreMs: 30, ...opciones }).then(r => ({ ...r, log: voip.log }));
};

test('la canción empieza solo al contestar y cuelga al terminar', async () => {
  const guion = { alLlamar: l => { assert.ok(!guion.sono); l.contestar(); }, alSonar: p => { guion.sono = true; p.emit('idle'); } };
  let avisos = 0;
  const r = await llamar(guion, { alContestar: () => avisos++ });
  assert.deepEqual([r.contesto, r.motivo, avisos], [true, 'fin', 1]);
  assert.deepEqual(r.log, ['llama a@lid', 'suscrito', 'suena x.mp3', 'colgar', 'fin', 'desmontado']);
});

test('distingue rechazo, falta de respuesta, colgar, cancelar y fallo, y siempre se desmonta', async () => {
  const casos = [
    ['rechazada', { alLlamar: l => l.acabar({ by: 'peer', reason: 'declined' }) }],
    ['sin-respuesta', {}],
    ['colgo', { alLlamar: l => l.contestar(), alSonar() { this.llamada.acabar({ by: 'peer' }); } }],
    ['fallo', { alLlamar: l => l.acabar({ by: 'media', reason: 'relay' }) }],
  ];
  for (const [motivo, guion] of casos) {
    const r = await llamar(guion);
    assert.equal(r.motivo, motivo);
    assert.equal(r.log.at(-1), 'desmontado');
    assert.equal(r.log.some(x => x.startsWith('suena')), motivo === 'colgo', motivo);
  }
  const control = new AbortController();
  assert.equal((await llamar({ alLlamar: l => { l.contestar(); control.abort(); } }, { señal: control.signal })).motivo, 'cancelada');
});

test('!playcall: permisos, no molestar, espera y una llamada a la vez', async t => {
  const textos = [], llamadas = [];
  let soltar;
  t.mock.method(U, 'isBotOwner', jid => jid === '1@s.whatsapp.net');
  t.mock.method(plugin, 'descargar', async () => ({ audio: 'x.mp3', titulo: 'Canción' }));
  t.mock.method(Llamadas, 'llamarConAudio', async ({ jid, alContestar }) => { llamadas.push(jid); alContestar(); await new Promise(r => { soltar = r; }); return { contesto: true, motivo: 'fin', segundos: 9 }; });
  const sock = { user: { id: '99:1@s.whatsapp.net' }, groupMetadata: async () => ({ participants: [1, 2, 3, 99].map(n => ({ id: `${n}@s.whatsapp.net` })) }) };
  const usar = (texto, de = 1, a) => plugin.run({
    sock, groupJid: 'g@g.us', senderJid: `${de}@s.whatsapp.net`, args: texto.split(' '),
    msg: { message: { extendedTextMessage: { contextInfo: a ? { mentionedJid: [`${a}@s.whatsapp.net`] } : {} } } },
    reply: async m => { textos.push(m.text); },
  });
  await usar('@2 hola', 2, 2); assert.match(textos.at(-1), /Solo los owners/);
  await usar('@2', 1, 2); assert.match(textos.at(-1), /Uso:/);
  await usar('@7 hola', 1, 7); assert.match(textos.at(-1), /no está en el grupo/);
  await usar('@99 hola', 1, 99); assert.match(textos.at(-1), /mí mismo/);
  await usar('off', 3);
  await usar('@3 hola', 1, 3); assert.match(textos.at(-1), /no quiere recibir/);
  assert.equal(llamadas.length, 0);

  const primera = usar('@2 despacito', 1, 2);
  while (!soltar) await new Promise(r => setImmediate(r));
  await usar('on', 3);
  await usar('@3 hola', 1, 3); assert.match(textos.at(-1), /Ya hay una llamada/);
  soltar(); await primera;
  assert.match(textos.at(-1), /@2 escuchó la canción completa/);
  assert.deepEqual(llamadas, ['2@s.whatsapp.net']);
  await usar('@2 otra', 1, 2); assert.match(textos.at(-1), /hace poco/);
  await usar('stop'); assert.match(textos.at(-1), /No hay ninguna/);
});
