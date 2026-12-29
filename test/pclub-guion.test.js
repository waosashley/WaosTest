require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../lib/utils');
const PClub = require('../lib/pclub');
const Guion = require('../lib/pclub-guion');
const { colocar, RATE } = require('../lib/escena-audio');
for (const c of ['natsuki', 'yuri', 'monika', 'sayori', 'miku', 'teto']) require(`../plugins/${c}`);

const EJEMPLO = `[NATSUKI — Voz molesta]

¡¿QUÉ ESTÁS MIRANDO, YURI?!

[YURI — Voz fría y elegante]

Oh, no te preocupes.
Escucha: no pasa nada.

[NATSUKI]

¡JA!

[PAUSA]

[MONIKA — Suspirando]

...Voy a necesitar vacaciones.`;
const G = 'guion@g.us';
const dirigido = async (_, e) => JSON.stringify({ guion: true, tonos: Object.fromEntries(JSON.parse(e).map(r => [r.n, `tone ${'abcdefgh'[r.n - 1]}`])) });
async function hacer(texto, { ia = dirigido, exigir = true, ...extra } = {}) {
  const dichas = [], salidas = [];
  let mezcla;
  const hecho = await PClub.interpretarGuion({
    sock: {}, msg: {}, groupJid: G, senderJid: '1@s.whatsapp.net', texto, exigir, ia,
    sintetizar: async r => { dichas.push(r); return Buffer.from('a'); }, mezclar: async v => { mezcla = v; return Buffer.from('mezcla'); },
    reply: async (m, o) => { salidas.push([m, o]); return { key: { id: `g${Math.random()}` } }; }, ...extra,
  });
  return { hecho, dichas, salidas, mezcla };
}
const quien = r => r.dichas.map(d => [d.personaje, d.texto]);

test('interpreta el guion con sus palabras, tonos, pausas y voces', async () => {
  PClub.cambiarAudio(G, true);
  for (const exigir of [true, false]) {
    const r = await hacer(EJEMPLO, { exigir });
    assert.equal(r.hecho, true);
    assert.deepEqual(quien(r), [['Natsuki', '¡¿Qué estás mirando, yuri?!'], ['Yuri', 'Oh, no te preocupes. Escucha: no pasa nada.'], ['Natsuki', '¡Ja!'], ['Monika', '...Voy a necesitar vacaciones.']]);
    assert.deepEqual(r.dichas.map(d => d.invitada.name), ['natsuki', 'yuri', 'natsuki', 'monika']);
    assert.deepEqual(r.dichas.map(d => d.tono), ['tone a', 'tone b', 'tone c', 'tone d']);
    assert.deepEqual(r.mezcla.map(v => !!v.pausa), [false, false, false, true]);
    assert.equal(r.salidas.length, 1);
    assert.match(r.salidas[0][1].quoted.message.conversation, /Natsuki, Yuri, Monika/);
  }
  const l = RATE;
  const [a, b] = [0, 1.2].map(pausa => colocar([{ largo: l }, { largo: l, pausa }]).inicios[1]);
  assert.equal(b - a, Math.round(1.2 * RATE));
});

test('entiende otros formatos y a varias a la vez', async () => {
  assert.deepEqual(quien(await hacer('🎬 La siesta\nSaori: (bostezando) Tengo sueño\n*Mónica:* Despierta (la sacude) ya\nNatasha (riendo): Jaja\nSaori y Monica: ¡Hola!\nTodas: Chau')), [
    ['Saori', 'Tengo sueño'], ['Monica', 'Despierta ya'], ['Natacha', 'Jaja'], ['Saori', '¡Hola!'], ['Monica', '¡Hola!'], ['Saori', 'Chau'], ['Monica', 'Chau'], ['Natacha', 'Chau'],
  ]);
  assert.deepEqual(quien(await hacer('KASANE TETO\nHola\n\nMIKU (feliz)\nHola Teto')), [['Kasane Teto', 'Hola'], ['Hatsune Miku', 'Hola Teto']]);
  assert.deepEqual(Guion.leer('[NATSUKI (gritando)] Ven', () => false).replicas.map(r => [r.nombre, r.indicacion, r.texto]), [['NATSUKI', 'gritando', 'Ven']]);
  const r = await hacer('[GOKU — Serio]\nHola\n[Saori]\nHola\n[Se cierra la puerta]\n[Jacinta]\nAdiós');
  assert.deepEqual(quien(r), [['Saori', 'Hola']]);
  assert.match(r.salidas[1][0].text, /GOKU, Jacinta/);
});

test('un formato raro lo convierte la IA, pero solo si no cambia las palabras', async () => {
  const raro = 'natsuki dice "ya basta" y se va\nluego yuri le contesta "espera"\nfin';
  const con = (...textos) => ({ ia: async () => JSON.stringify({ guion: true, replicas: [{ personaje: 'natsuki', tono: 'angry', texto: textos[0] }, { personaje: 'yuri', tono: 'x"]', texto: textos[1] }] }) });
  const bien = await hacer(raro, { ...con('Ya basta.', 'espera'), exigir: false });
  assert.deepEqual(bien.dichas.map(d => [d.personaje, d.texto, d.tono]), [['Natsuki', 'Ya basta.', 'angry'], ['Yuri', 'espera', undefined]]);
  assert.equal((await hacer(raro, { ...con('ya basta tonta', 'espera'), exigir: false })).hecho, false);
  assert.match((await hacer(raro, con('ya basta tonta', 'espera'))).salidas[0][0].text, /No entendí/);
});

test('en !pclub escena, una idea sigue siendo una idea', async () => {
  const nunca = async () => assert.fail('no hace falta la IA');
  assert.equal((await hacer('Saori roba el kiosco con Vanny', { exigir: false, ia: nunca })).hecho, false);
  assert.equal((await hacer('Saori: quiere robar el kiosco\nVanny: la ayuda', { exigir: false, ia: async () => '{"guion":false}' })).hecho, false);
  assert.equal((await hacer('Lugar: la playa\nHay sol\nSaori se pierde', { exigir: false, ia: async () => '{"guion":false,"replicas":[]}' })).hecho, false);
  assert.equal((await hacer(EJEMPLO, { ia: async () => { throw new Error('caída'); } })).dichas.length, 4, 'sin IA se lee igual');
});

test('avisa si falta el audio, si es muy largo o si no se graba', async () => {
  assert.match((await hacer('Saori: hola\n'.repeat(70))).salidas[0][0].text, /muy largo/);
  assert.match((await hacer('Jacinta: hola')).salidas[0][0].text, /Nadie de este guion tiene voz/);
  assert.match((await hacer(EJEMPLO, { sintetizar: async () => null })).salidas[0][0].text, /No pude grabar/);
  PClub.cambiarAudio(G, false);
  assert.match((await hacer(EJEMPLO)).salidas[0][0].text, /audio está apagado/);
  PClub.cambiarAudio(G, true);
});

test('!pclub guion conserva los saltos de línea y acepta el mensaje citado', async t => {
  PClub.cambiarActivo(G, true);
  const pedidos = [];
  t.mock.method(PClub, 'interpretarGuion', async o => { pedidos.push([o.texto, o.exigir]); return true; });
  t.mock.method(PClub, 'espera', () => 0);
  const pedir = async (texto, msg = {}) => {
    const avisos = [];
    await require('../plugins/pclub').run({ sock: {}, msg, groupJid: G, senderJid: '1@s.whatsapp.net', args: texto.split(/\s+/).slice(1), commandText: U.getPrefix() + texto, reply: async m => avisos.push(m.text) });
    return avisos;
  };
  await pedir('pclub guión\nSaori: hola\nVanny: chau');
  await pedir('pclub escena [SAORI]\nhola');
  await pedir('pclub guion', { message: { extendedTextMessage: { text: 'x', contextInfo: { stanzaId: 'q', quotedMessage: { conversation: 'Saori: hola\nMisi: ok' } } } } });
  assert.deepEqual(pedidos, [['Saori: hola\nVanny: chau', true], ['[SAORI]\nhola', false], ['Saori: hola\nMisi: ok', true]]);
  assert.match((await pedir('pclub guion'))[0], /Escribe el guion/);
});

test('una escena escrita por la IA se puede corregir y volver a leer sin perder nada', async () => {
  const PClub = require('../lib/pclub');
  let entrada;
  const texto = await PClub.escribirEscena('Monika y Saori oyen un ruido', async (_s, e) => { entrada = JSON.parse(e); return '🎬 *El ruido*\n*Saori:* [asustada] ¿Qué fue eso?\n*Monika:* [enojada, encima] ¡Silencio!\n*Saori:* [normal] Bueno.'; });
  assert.deepEqual([entrada.modo, entrada.invitadas.map(v => v.nombre)], ['escena_voz', ['Monika']]);
  assert.equal(texto, '🎬 El ruido\nSaori (asustada): ¿Qué fue eso?\nMonika (enojada, encima): ¡Silencio!\nSaori: Bueno.');
  const g = await PClub.montarGuion(texto, async () => '{"guion":true,"tonos":{"3":"calm"}}');
  assert.equal(g.titulo, 'El ruido');
  assert.deepEqual(g.replicas.map(r => [r.personaje, r.emocion, r.tono, r.union, !!r.invitada]), [['Saori', 'asustada', undefined, undefined, false], ['Monika', 'enojada', undefined, 'encima', true], ['Saori', 'normal', 'calm', undefined, false]]);
  assert.match((await PClub.montarGuion('Saori: hola\n'.repeat(61))).error, /muy largo/);
});
