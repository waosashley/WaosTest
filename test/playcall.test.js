require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const U = require('../lib/utils');
const Llamadas = require('../lib/llamadas');
const P = require('../lib/playcall');
const plugin = require('../plugins/playcall');

const Estado = { Active: 'active', Ended: 'ended' };
// Imitación de baileys-voip: guion(llamada, reproductor) decide qué hace la otra persona
function voipFalso(guion) {
  const log = [];
  class Llamada extends EventEmitter {
    status = 'offering'; state = {}; oido = new PassThrough();
    receiver = { subscribe: () => this.oido };
    acabar(endReason) { if (this.status === 'ended') return; this.status = 'ended'; this.state = { endReason }; log.push('fin'); this.emit('ended'); }
    contestar() { this.status = 'active'; this.emit('active'); }
    async hangup() { log.push('colgar'); this.acabar({ by: 'local' }); }
    subscribe(p) { this.conectado = p; log.push(`oye ${p.state.resource?.ruta || 'nada'}`); }
  }
  return {
    log, CallStatus: Estado, AudioPlayerStatus: { Idle: 'idle' },
    createAudioResource: ruta => ({ ruta, playbackDuration: 1000 }),
    createAudioPlayer: () => Object.assign(new EventEmitter(), {
      state: { status: 'idle' },
      play(resource) { this.state = { status: 'playing', resource }; log.push(`suena ${resource.ruta}`); setImmediate(() => guion.alSonar?.(this)); },
      stop() { if (this.state.status === 'idle') return; const antes = this.state; this.state = { status: 'idle' }; this.emit('idle', antes); },
    }),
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
  const guion = { alLlamar: l => { assert.ok(!guion.sono); l.contestar(); }, alSonar: p => { guion.sono = true; p.stop(); } };
  let avisos = 0;
  const r = await llamar(guion, { alContestar: () => avisos++ });
  assert.deepEqual([r.contesto, r.motivo, avisos], [true, 'fin', 1]);
  assert.deepEqual(r.log, ['llama a@lid', 'oye nada', 'suena x.mp3', 'colgar', 'fin', 'desmontado']);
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

test('una voz interrumpe la música, varias esperan turno y luego la música sigue', async () => {
  const oido = [], acabo = [], voip = voipFalso({ alLlamar: l => { l.contestar(); l.oido.write('hola'); } });
  let l;
  const control = await Llamadas.marcar({ sock: {}, jid: 'a@lid', alOir: d => oido.push(String(d)), alAcabar: t => acabo.push(t), alContestar: c => { l = c; c.musica('m'); c.voz('v1'); c.voz('v2'); } }, { voip });
  while (!oido.length) await new Promise(r => setImmediate(r));
  assert.equal(voip.log.at(-1), 'oye v1');
  const voz = voip.log.length;
  l.colgar('fin');
  assert.equal((await control.fin).motivo, 'fin');
  assert.deepEqual([oido, voip.log.slice(voz)], [['hola'], ['colgar', 'fin', 'desmontado']], 'al colgar no se cambia de sonido');

  const guion = { alLlamar: x => x.contestar(), alSonar: p => { if (/^v/.test(p.state.resource?.ruta)) p.stop(); } }, otro = voipFalso(guion);
  const c2 = await Llamadas.marcar({ sock: {}, jid: 'a@lid', alAcabar: t => { acabo.push(t); if (acabo.length === 2) c2.colgar('fin'); }, alContestar: c => { c.musica('m'); c.voz('v1'); c.voz('v2'); } }, { voip: otro });
  await c2.fin;
  assert.deepEqual(acabo, ['voz', 'voz']);
  assert.deepEqual(otro.log.filter(x => x.startsWith('oye')), ['oye nada', 'oye v1', 'oye v2', 'oye m']);
});

test('!playcall: permisos, no molestar, espera y una llamada a la vez', async t => {
  const textos = [], llamadas = [];
  let soltar;
  t.mock.method(U, 'isBotOwner', jid => jid === '1@s.whatsapp.net');
  t.mock.method(P, 'descargar', async () => ({ audio: 'x.mp3', titulo: 'Canción' }));
  t.mock.method(Llamadas, 'llamarConAudio', async ({ jid, alContestar }) => { llamadas.push(jid); alContestar(); await new Promise(r => { soltar = r; }); return { contesto: true, motivo: 'fin', segundos: 9 }; });
  const sock = { user: { id: '99:1@s.whatsapp.net' }, groupMetadata: async () => ({ participants: [1, 2, 3, 99].map(n => ({ id: `${n}@s.whatsapp.net` })) }) };
  t.mock.method(U, 'esPrincipalVerdadera', () => false);
  const usar = (texto, de = 1, a, subbot = false) => plugin.run({
    sock, subbot, groupJid: 'g@g.us', senderJid: `${de}@s.whatsapp.net`, args: texto.split(' '),
    msg: { message: { extendedTextMessage: { contextInfo: a ? { mentionedJid: [`${a}@s.whatsapp.net`] } : {} } } },
    reply: async m => { textos.push(m.text); },
  });
  await usar('@2 hola', 2, 2); assert.match(textos.at(-1), /Solo los owners/);
  await usar('@2 hola', 1, 2, true); assert.match(textos.at(-1), /Solo la dueña principal/, 'un owner no llama con el subbot');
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
