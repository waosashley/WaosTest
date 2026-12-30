require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../lib/utils');
const PClub = require('../lib/pclub');
const plugin = require('../plugins/pclub');

const grupo = 'pclub@g.us';
const sock = {};
let n = 0;
const crearReply = textos => async m => { textos.push(m.text); return { key: { id: `id${++n}` } }; };

test('reconoce el personaje pedido y da formato de WhatsApp', () => {
  assert.deepEqual(PClub.destinatarias('Saori, hola'), ['Saori']);
  assert.deepEqual(PClub.destinatarias('natasha qué tal'), ['Natacha']);
  assert.deepEqual(PClub.destinatarias('pe-na hola'), ['Pe-Na']);
  assert.deepEqual(PClub.destinatarias('hola saori'), ['Saori']);
  assert.deepEqual(PClub.destinatarias('Mónica, Yasuri: hola'), ['Monica', 'Yasuri']);
  assert.deepEqual(PClub.destinatarias('saori y monica hola'), ['Saori', 'Monica']);
  assert.deepEqual(PClub.destinatarias('Luis Miguela, hola'), ['Luis Miguela']);
  assert.deepEqual(PClub.destinatarias('la kiosquera hola'), ['Kiosquera']);
  assert.deepEqual(PClub.destinatarias('saori y luis miguela hola'), ['Saori', 'Luis Miguela']);
  assert.deepEqual(PClub.destinatarias('luis miguela y saori hola'), ['Luis Miguela', 'Saori']);
  assert.deepEqual(PClub.destinatarias('papitas'), ['Papitas']);
  assert.equal(PClub.formatear('Mónica: a\n**La kiosquera:** b\nYuri: c'), '*Monica:* a\n*Kiosquera:* b\nYuri: c');
  assert.equal(PClub.formatear('Saori: ¡Hola!\n**Pe-Na:** Oe\n**Monica**: Voten\nLuis Miguela: No\nNota: algo'),
    '*Saori:* ¡Hola!\n*Pe-Na:* Oe\n*Monica:* Voten\n*Luis Miguela:* No\nNota: algo');
});

test('empieza apagada y solo un owner la activa', async t => {
  const textos = [];
  const ctx = { sock, groupJid: grupo, senderJid: '1@s.whatsapp.net', isAdmin: true, reply: crearReply(textos) };
  await plugin.run({ ...ctx, args: ['hola'] });
  assert.match(textos.at(-1), /apagada/);
  await plugin.run({ ...ctx, args: ['on'] });
  assert.match(textos.at(-1), /Solo los owners/);
  assert.equal(PClub.activo(grupo), false);
  t.mock.method(U, 'isBotOwner', () => true);
  await plugin.run({ ...ctx, args: ['on'] });
  assert.equal(PClub.activo(grupo), true);
});

test('recuerda la conversación por grupo, sigue las citas y se puede reiniciar', async () => {
  PClub.cambiarActivo(grupo, true);
  PClub.cambiarModo(grupo, 'solo');
  const textos = [];
  const entradas = [];
  const ia = async (sistema, entrada) => {
    assert.equal(sistema, PClub.SISTEMA);
    entradas.push(JSON.parse(entrada));
    return 'Saori: ¡Mango!';
  };
  const ctx = { sock, groupJid: grupo, senderJid: '2@s.whatsapp.net', reply: crearReply(textos), ia };
  await PClub.responder({ ...ctx, texto: 'saori hola' });
  const id = `id${n}`;
  assert.equal(PClub.esRespuesta(id), true);
  assert.equal(PClub.esRespuesta('otro'), false);
  assert.equal(PClub.esRespuesta(undefined), false);
  assert.equal(entradas[0].responden[0], 'Saori');
  assert.deepEqual(entradas[0].conversacion, []);

  await PClub.responderCita({ ...ctx, texto: '¿y tú?' });
  assert.equal(entradas[1].conversacion[0].respuesta, '*Saori:* ¡Mango!');
  await PClub.responderCita({ ...ctx, texto: 'otra vez' }); // demasiado pronto
  assert.equal(entradas.length, 2);

  for (let i = 0; i < 20; i++) await PClub.responder({ ...ctx, texto: 'x'.repeat(1500) });
  assert.ok(JSON.stringify(entradas.at(-1).conversacion).length <= 8000);
  assert.equal(entradas.at(-1).mensaje.length, 1000);

  PClub.olvidar(grupo);
  await PClub.responder({ ...ctx, texto: 'hola' });
  assert.deepEqual(entradas.at(-1).conversacion, []);

  PClub.cambiarActivo(grupo, false);
  const antes = entradas.length;
  await PClub.responderCita({ ...ctx, senderJid: '3@s.whatsapp.net', texto: 'hola' });
  assert.equal(entradas.length, antes);
});

test('la espera es por persona', () => {
  assert.equal(PClub.espera('g', 'a@s', 100000), 0);
  assert.equal(PClub.espera('g', 'a@s', 103000), 5);
  assert.equal(PClub.espera('g', 'b@s', 103000), 0);
  assert.equal(PClub.espera('g', 'a@s', 108000), 0);
});

test('en modo audio manda una nota de voz por personaje y escribe lo que no tiene voz', async () => {
  const g = 'audio@g.us';
  PClub.cambiarActivo(g, true);
  PClub.cambiarModo(g, 'solo');
  PClub.cambiarAudio(g, true);
  for (const { voz } of Object.values(PClub.VOCES)) assert.match(voz, /^[0-9a-f]{32}$/);
  const enviados = [];
  const citas = [];
  let entrada;
  let salida = 'Monica: Voten.\nPor mí.\nSaori: ¡Mango!\nMisi: Hola.\nYasuri: No.\nNatacha: Falla.';
  const ctx = {
    sock, groupJid: g, senderJid: '4@s.whatsapp.net', texto: 'hola',
    ia: async (_, e) => { entrada = JSON.parse(e); return salida; },
    reply: async (m, opts) => { enviados.push(m); citas.push(opts?.quoted); return { key: { id: `v${enviados.length}` } }; },
    sintetizar: async p => (['Monica', 'Yasuri'].includes(p.personaje) ? Buffer.from(p.texto) : null),
  };
  await PClub.responder(ctx);
  assert.equal(entrada.modo, 'voz');
  assert.deepEqual(enviados.map(m => m.text || String(m.audio)), ['Voten.\nPor mí.', '*Saori:* ¡Mango!\n*Misi:* Hola.', 'No.', '*Natacha:* Falla.']);
  assert.deepEqual(citas.map(c => c?.message.conversation), ['Monica:', undefined, 'Yasuri:', undefined]);
  assert.equal(citas[0].key.participant, ctx.senderJid);
  assert.ok(['v1', 'v4'].every(PClub.esRespuesta));

  enviados.length = 0;
  salida = 'Dejo el juego un momento.\n\n¿Estás a salvo?';
  await PClub.responder(ctx);
  assert.deepEqual(enviados, [{ text: salida }]);
});

test('!pclub elenco separa a quienes tienen voz, aunque la IA esté apagada', async () => {
  let texto;
  await plugin.run({ sock, groupJid: 'elenco@g.us', senderJid: '5@s.whatsapp.net', args: ['Elenco'], reply: async m => { texto = m.text; } });
  const [conVoz, sinVoz] = texto.split('Solo por escrito');
  for (const c of ['monica', 'saori', 'yasuri', 'natasha', 'vladimita', 'vanny', 'misi', 'pena', 'luismiguela', 'papitas']) assert.match(conVoz, new RegExp(`!${c} <texto>`));
  assert.match(sinVoz, /Kiosquera/);
  assert.match(sinVoz, /apagada/);
  assert.ok(Object.keys(PClub.VOCES).every(n => PClub.PERSONAJES[n]));
});

test('tiene en cuenta el texto del mensaje citado y lo recuerda', async () => {
  const g = 'cita@g.us';
  PClub.cambiarActivo(g, true);
  const entradas = [];
  const cita = quotedMessage => ({ message: { extendedTextMessage: { text: 'x', contextInfo: { stanzaId: 'ajeno', participant: '9@s.whatsapp.net', quotedMessage } } } });
  const preguntar = msg => PClub.responder({
    sock, msg, groupJid: g, senderJid: '6@s.whatsapp.net', texto: '¿qué opinas?',
    ia: async (_, e) => { entradas.push(JSON.parse(e)); return 'Yasuri: No.'; }, reply: async () => ({ key: { id: 'cita1' } }),
  });
  await preguntar(cita({ ephemeralMessage: { message: { conversation: 'me robaron el pan' } } }));
  assert.deepEqual(entradas[0].responde_a, { autor: 'Alguien del grupo', mensaje: 'me robaron el pan' });
  await preguntar(cita({ audioMessage: {} }));
  assert.equal(entradas[1].responde_a, undefined);
  assert.equal(entradas[1].conversacion[0].responde_a.mensaje, 'me robaron el pan');
  await preguntar(undefined);
  assert.equal(entradas[2].responde_a, undefined);
});

test('mira la foto enviada o citada, pero no las de ver una vez', async () => {
  const g = 'foto@g.us';
  PClub.cambiarActivo(g, true);
  const llamadas = [];
  const textos = [];
  const citada = quotedMessage => ({ message: { extendedTextMessage: { text: 'x', contextInfo: { stanzaId: 'f', participant: '9@s.whatsapp.net', quotedMessage } } } });
  const enviar = msg => PClub.responder({
    sock, msg, groupJid: g, senderJid: '7@s.whatsapp.net', texto: '¿qué ves?', preparar: async m => Buffer.from(m.url),
    ia: async (_, e, imagen) => { llamadas.push({ e: JSON.parse(e), imagen: imagen && String(imagen) }); return 'Saori: ¡Un mango!'; },
    reply: async m => { textos.push(m.text); return { key: { id: 'foto1' } }; },
  });
  await enviar({ message: { imageMessage: { url: 'directa' } } });
  await enviar(citada({ ephemeralMessage: { message: { imageMessage: { url: 'citada', caption: 'mi perro' } } } }));
  await enviar(citada({ conversation: 'hola' }));
  assert.deepEqual(llamadas.map(l => l.imagen || null), ['directa', 'citada', null]);
  assert.equal(llamadas[1].e.responde_a.mensaje, 'mi perro');
  assert.equal(llamadas[2].e.conversacion[0].imagen, true);
  assert.doesNotMatch(JSON.stringify(llamadas[2].e), /directa/);

  for (const m of [{ viewOnceMessageV2: { message: { imageMessage: { url: 'x' } } } }, { imageMessage: { url: 'x', viewOnce: true } }, { ephemeralMessage: { message: { viewOnceMessage: { message: { imageMessage: { url: 'x' } } } } } }]) {
    await enviar(citada(m));
    assert.match(textos.at(-1), /ver una vez/);
  }
  assert.equal(llamadas.length, 3);
});

test('distingue a quién se le habla de quién es el tema', () => {
  const casos = {
    'oye Saori que tal tu día': ['Saori'],
    'Saori que piensas de Vanny': ['Saori'],
    'Saori ¿Vanny y Misi son amigas?': ['Saori'],
    'a ver, Mónica: ¿y Saori?': ['Monica'],
    'Monica, Saori y Yasuri, preséntense': ['Monica', 'Saori', 'Yasuri'],
    'hola, la kiosquera': ['Kiosquera'],
    '¿qué opinan de Vanny?': null,
    'dile a Saori que hola': null,
    '¿qué tal tu día, Saori?': null,
    'Saori, Vanny te odia': null,
    'mira a Saori': null,
    hola: null,
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.deepEqual(PClub.destinatarias(texto), esperado, texto);
});

test('solo contesta a quien se le habla, y las escenas no se filtran', async () => {
  const g = 'quien@g.us';
  PClub.cambiarActivo(g, true);
  PClub.cambiarModo(g, 'solo');
  const textos = [];
  let entrada;
  let salida = 'Saori: Me cae bien.\nVanny: ¡Mentira!\nSaori: Bueno, casi.';
  const pedir = (texto, extra) => PClub.responder({
    sock, groupJid: g, senderJid: '8@s.whatsapp.net', texto, ...extra,
    ia: async (_, e) => { entrada = JSON.parse(e); return salida; }, reply: async m => { textos.push(m.text); return { key: { id: 'q1' } }; },
  });
  await pedir('Saori que piensas de Vanny');
  assert.deepEqual(entrada.responden, ['Saori']);
  assert.equal(textos.at(-1), '*Saori:* Me cae bien.\n*Saori:* Bueno, casi.');
  assert.equal(entrada.modo, undefined);

  await pedir(' Saori roba el kiosco', { escena: true });
  assert.equal(entrada.modo, 'escena');
  assert.equal(entrada.responden, undefined);
  assert.match(textos.at(-1), /Vanny/);
  await pedir('', { escena: true });
  assert.equal(entrada.mensaje, 'Escena: idea libre');
  PClub.cambiarAudio(g, true);
  await pedir('x', { escena: true, sintetizar: async () => null });
  assert.equal(entrada.modo, 'escena_voz');

  salida = 'Dejo el juego un momento. ¿Estás a salvo?';
  await pedir('saori me siento muy mal', { sintetizar: async () => null });
  assert.equal(textos.at(-1), salida);
  assert.equal(PClub.espera('e', 'a@s', 0, PClub.ESPERA_ESCENA_MS), 0);
  assert.equal(PClub.espera('e', 'a@s', 10000), 20);
});

test('limpia las acotaciones de las escenas', () => {
  const escena = '🎬 *Robo*\n\n*Vanny:* *(Emocionada)* ¡Mi plan!\n\n_(Suena un trueno.)*\n*Misi:* Sí. _(abre una caja)_ ¿Y ahora?\n*Saori:* (llora)';
  assert.equal(PClub.limpiarEscena(escena, false), '🎬 *Robo*\n*Vanny:* ¡Mi plan!\n_(Suena un trueno.)_\n*Misi:* Sí. ¿Y ahora?');
  assert.doesNotMatch(PClub.limpiarEscena(escena, true), /trueno/);
});

test('la escena con voz sale en un solo audio y las voces se pisan donde toca', async () => {
  const { colocar, RATE } = require('../lib/escena-audio');
  const guion = PClub.leerGuion('🎬 *Noche 5*\n*Monica:* [asustada, encima] ¿Oyeron?\n*Natacha:* [enojada, encima] ¡La puerta!\n*Saori:* Manguito');
  assert.equal(guion.titulo, 'Noche 5');
  assert.deepEqual(guion.replicas.map(r => [r.emocion, r.union]), [['asustada', undefined], ['enojada', 'encima'], [undefined, undefined]]);
  assert.doesNotMatch(guion.texto, /\[/);

  const l = 2 * RATE;
  const { inicios, total } = colocar([{ largo: l }, { largo: l, union: 'encima' }, { largo: l }, { largo: l, union: 'juntas' }]);
  assert.ok(inicios[1] > inicios[0] && inicios[1] < l);
  assert.ok(inicios[2] > inicios[1] + l);
  assert.ok(inicios[3] - inicios[2] < RATE / 5);
  assert.equal(total, inicios[3] + l);

  const enviar = async falla => {
    const enviados = [];
    await PClub.enviarEscena(guion, {
      groupJid: 'e@g.us', senderJid: '1@s.whatsapp.net', reply: async (m, o) => { enviados.push([m, o]); return {}; },
      sintetizar: async r => (falla.includes(r.personaje) ? null : Buffer.from(r.personaje)),
      mezclar: async voces => Buffer.from(String(voces.length)),
    });
    return enviados;
  };
  const bien = await enviar([]);
  assert.equal(bien.length, 1);
  assert.equal(String(bien[0][0].audio), '3');
  assert.match(bien[0][1].quoted.message.conversation, /Noche 5\nMonica, Natacha, Saori/);
  assert.equal((await enviar(['Saori']))[1][0].text, guion.texto);
  assert.deepEqual((await enviar(['Monica', 'Natacha', 'Saori'])).map(([m]) => Object.keys(m)), [['text']]);
});

test('pide evitar los chistes gastados, salvo que se pregunte por ellos', () => {
  const turno = respuesta => ({ respuesta });
  const permitir = () => 0;
  const plata = 'el presupuesto o la falta de plata';
  assert.deepEqual(PClub.gastados([], 'hola', permitir), []);
  assert.deepEqual(PClub.gastados([turno('No hay presupuesto.')], 'hola', permitir), [plata]);
  assert.deepEqual(PClub.gastados([turno('No hay presupuesto.')], '¿y el presupuesto?', permitir), []);
  assert.deepEqual(PClub.gastados([turno('No hay plata.'), ...Array(6).fill(turno('Bien.'))], 'hola', permitir), []);
  assert.deepEqual(PClub.gastados([turno('Gru: ¡Robaré la luna!')], 'hola', permitir), ['la luna y robarla']);
  assert.deepEqual(PClub.gastados([turno('Gru: ¡Robaré la luna!')], 'Gru, ¿y la luna?', permitir), []);
  const siempre = PClub.gastados([], 'Monica, ¿por qué votar por ti?', () => 0.9);
  assert.deepEqual(siempre, [plata, 'los mangos', 'la rotoscopia']);
});

test('al responder a un mensaje del elenco sigue hablando quien lo dijo', async () => {
  const g = 'citas@g.us';
  PClub.cambiarActivo(g, true);
  PClub.cambiarModo(g, 'solo');
  PClub.cambiarAudio(g, true);
  let n = 0;
  let entrada;
  let ultimos;
  const pedir = async (texto, salida, cita, via = 'responder') => {
    ultimos = [];
    const msg = { message: { extendedTextMessage: { text: texto, contextInfo: cita && { stanzaId: cita, participant: 'bot@s.whatsapp.net', quotedMessage: { audioMessage: {} } } } } };
    await PClub[via]({
      sock, msg, groupJid: g, senderJid: `${100 + n}@s.whatsapp.net`, texto, sintetizar: async p => Buffer.from(p.personaje),
      ia: async (_, e) => { entrada = JSON.parse(e); return salida; },
      reply: async m => { const id = `cita${n++}`; ultimos.push({ id, voz: m.audio && String(m.audio) }); return { key: { id } }; },
    });
    return ultimos;
  };
  const varias = 'Monica: a\nLuis Miguela: b\nSaori: c';
  const [audio] = await pedir('Luis Miguela ¿cómo estás?', 'Luis Miguela: Regia.');

  assert.deepEqual((await pedir('¿y por qué?', varias, audio.id, 'responderCita')).map(m => m.voz), ['Luis Miguela']);
  assert.deepEqual(entrada.responden, ['Luis Miguela']);
  assert.deepEqual(entrada.responde_a, { autor: 'Luis Miguela', mensaje: '*Luis Miguela:* Regia.' });

  // Nombrar a otra puede ser hablarle o ser el tema: decide la IA, pero solo entre ellas dos
  assert.deepEqual((await pedir('¿qué piensas de Saori?', varias, audio.id)).map(m => m.voz), ['Luis Miguela', 'Saori']);
  assert.deepEqual(entrada.citan_a, ['Luis Miguela']);
  assert.deepEqual((await pedir('Saori ¿y tú?', varias, audio.id)).map(m => m.voz), ['Saori']);
  assert.equal((await pedir('¿qué opinan todas?', varias, audio.id)).length, 3);

  const [, segunda] = await pedir('¿qué hacen?', varias);
  await pedir('¿en serio?', varias, segunda.id);
  assert.deepEqual(entrada.responden, ['Luis Miguela']);
  assert.equal((await pedir('hola', varias, 'ajeno')).length, 3);
});

test('fuera de las escenas no quedan etiquetas ni nombres a mitad de línea', () => {
  assert.equal(PClub.limpiarChat('*Luis Miguela:* [normal] Che. *Luis Miguela:* [enojada, encima] ¡No! [riendo] Bueno.'),
    '*Luis Miguela:* Che.\n*Luis Miguela:* ¡No! Bueno.');
  assert.equal(PClub.limpiarChat('*Saori:* Hola *ojo:* mira [1]'), '*Saori:* Hola *ojo:* mira [1]');
});

test('cada día a las 3:00 de Bogotá olvida todos los grupos, sin perder quién habló', async () => {
  const hora = t => Date.parse(`${t}:00-05:00`);
  let entrada;
  const pedir = (g, texto, id, cita) => PClub.responder({
    sock, groupJid: g, senderJid: '5@s.whatsapp.net', texto,
    msg: { message: { extendedTextMessage: { text: texto, contextInfo: cita && { stanzaId: cita, participant: 'b@s.whatsapp.net', quotedMessage: { audioMessage: {} } } } } },
    ia: async (_, e) => { entrada = JSON.parse(e); return 'Misi: Sí.'; }, reply: async () => ({ key: { id } }),
  });
  PClub.reinicioDiario(hora('2030-01-10T12:00'));
  for (const g of ['r1@g.us', 'r2@g.us']) { PClub.cambiarActivo(g, true); PClub.cambiarModo(g, 'solo'); await pedir(g, 'hola', `${g}-a`); }

  assert.equal(PClub.reinicioDiario(hora('2030-01-11T02:59')), false);
  await pedir('r1@g.us', 'hola', 'r-b');
  assert.equal(entrada.conversacion.length, 1);
  assert.equal(PClub.reinicioDiario(hora('2030-01-11T03:00')), true);
  assert.equal(PClub.reinicioDiario(hora('2030-01-11T03:01')), false);
  for (const g of ['r1@g.us', 'r2@g.us']) {
    assert.equal(PClub.activo(g), true);
    await pedir(g, '¿y eso?', `${g}-c`, `${g}-a`);
    assert.equal(entrada.conversacion.length, 0);
    assert.deepEqual(entrada.responden, ['Misi']);
    assert.equal(entrada.responde_a, undefined);
  }
  assert.equal(PClub.reinicioDiario(hora('2030-01-14T10:00')), true); // estuvo apagado varios días
});

test('los admins eligen para todo el grupo si los demás personajes se meten en la charla', async () => {
  const plugin = require('../plugins/pclub');
  const g = 'modos@g.us';
  PClub.cambiarActivo(g, true);
  PClub.cambiarModo(g, 'solo');
  const textos = [];
  const comando = (args, senderJid) => plugin.run({ sock, groupJid: g, senderJid, isAdmin: senderJid === ana, args: args.split(' '), reply: async m => { textos.push(m.text); } });
  let entrada;
  const pedir = async (senderJid, texto) => {
    let salida;
    await PClub.responder({
      sock, groupJid: g, senderJid, texto, ia: async (_, e) => { entrada = JSON.parse(e); return 'Vanny: ¿Sí o no, Misi?\nMisi: Sí.'; },
      reply: async m => { salida = m.text; return { key: { id: 'mo1' } }; },
    });
    return salida;
  };
  const [ana, eva] = ['11@s.whatsapp.net', '22@s.whatsapp.net'];
  assert.doesNotMatch(await pedir(ana, 'Vanny hola'), /Misi:/);
  assert.deepEqual([entrada.responden, entrada.charla], [['Vanny'], undefined]);

  await comando('modo grupo', eva);
  assert.match(textos.at(-1), /Solo los admins/);
  assert.equal(PClub.modoDe(g), 'solo');
  await comando('modo grupo', ana);
  assert.match(textos.at(-1), /grupo/);
  assert.match(await pedir(ana, 'Vanny hola'), /\*Misi:\*/);
  assert.deepEqual([entrada.responden, entrada.charla, entrada.principales], [undefined, 'grupo', ['Vanny']]);
  assert.match(await pedir(eva, 'Vanny hola'), /\*Misi:\*/, 'vale también para los demás');
  assert.equal(PClub.modoDe('otro@g.us'), 'unificado');

  PClub.olvidar(g);
  assert.equal(PClub.modoDe(g), 'grupo');
  await comando('modo', eva);
  assert.match(textos.at(-1), /Modo del grupo: \*grupo/);
  await comando('solo', ana);
  assert.equal(PClub.modoDe(g), 'solo');
  await comando('modo unificado', ana);
  assert.match(textos.at(-1), /unificado[^]*audio está apagado/);
});

test('el modo unificado contesta en un solo audio', async () => {
  const charla = PClub.leerCharla('*Vanny:* [enojada] ¡Mi plan!\n*Misi:* [normal, encima] Sí.');
  assert.equal(charla.titulo, '');
  assert.deepEqual(charla.replicas.map(r => [r.personaje, r.emocion, r.union]), [['Vanny', 'enojada', undefined], ['Misi', 'normal', 'encima']]);
  assert.equal(PClub.leerCharla('Dejo el juego un momento. ¿Estás a salvo?'), null);

  const g = 'unida@g.us';
  PClub.cambiarActivo(g, true);
  PClub.cambiarModo(g, 'unificado');
  let entrada;
  const pedir = async () => {
    const enviados = [];
    await PClub.responder({
      sock, groupJid: g, senderJid: '1@s.whatsapp.net', texto: 'Vanny hola',
      ia: async (_, e) => { entrada = JSON.parse(e); return 'Vanny: [feliz] ¿Sí o no?\nMisi: [normal, encima] Sí.'; },
      sintetizar: async () => TONO, reply: async (m, o) => { enviados.push([m, o]); return { key: { id: `u${enviados.length}` } }; },
    });
    return enviados;
  };
  const TONO = await require('../lib/voz-fish').aOgg(['-f', 's16le', '-ar', '24000', '-ac', '1'], s => {
    const pcm = Buffer.alloc(24000);
    for (let i = 0; i < 12000; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), i * 2);
    s.end(pcm);
  });
  const [[texto]] = await pedir();
  assert.deepEqual([entrada.modo, entrada.charla], [undefined, 'grupo']);
  assert.equal(texto.text, '*Vanny:* ¿Sí o no?\n*Misi:* Sí.');

  PClub.cambiarAudio(g, true);
  const enviados = await pedir();
  assert.equal(entrada.modo, 'voz_unida');
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0][0].audio.toString('latin1', 0, 4), 'OggS');
  assert.equal(enviados[0][1].quoted.message.conversation, 'Vanny, Misi:');
});

test('la dueña y los owners siempre lo usan y con audio, aunque esté apagado en el grupo', async t => {
  t.mock.method(U, 'esDuenaPrincipal', (...jids) => jids.includes('77@s.whatsapp.net'));
  const g = 'apagado@g.us';
  const enviados = [];
  const ctx = {
    sock, groupJid: g, texto: 'saori hola', ia: async () => 'Saori: ¡Mango!', sintetizar: async p => Buffer.from(p.texto),
    reply: async m => { enviados.push(m.text || String(m.audio)); return { key: { id: `siempre${enviados.length}` } }; },
  };
  const owner = { ...ctx, senderJid: '7@lid', senderPn: '77@s.whatsapp.net' };
  PClub.cambiarModo(g, 'solo');
  await PClub.responder(owner);
  await PClub.responderCita(owner);
  assert.deepEqual(enviados, ['¡Mango!', '¡Mango!']);
  assert.equal(PClub.activo(g), false, 'para los demás sigue apagado');
  await PClub.responderCita({ ...ctx, senderJid: '8@lid', senderPn: '88@s.whatsapp.net' });
  assert.equal(enviados.length, 2);

  // Desde el propio número del subbot, igual que la dueña
  await PClub.responder({ ...ctx, senderJid: '9@s.whatsapp.net', subbot: true, msg: { key: { fromMe: true }, message: {} } });
  assert.equal(enviados.at(-1), '¡Mango!');

  // Con la IA activada pero sin audio: los demás, por escrito; la owner, con voz
  PClub.cambiarActivo(g, true);
  await PClub.responder({ ...ctx, senderJid: '8@lid', senderPn: '88@s.whatsapp.net' });
  await PClub.responder(owner);
  assert.deepEqual(enviados.slice(-2), ['*Saori:* ¡Mango!', '¡Mango!']);

  // El comando: apagado para quien no es owner, disponible para quien sí
  PClub.cambiarActivo(g, false);
  t.mock.method(PClub, 'responder', async c => { enviados.push(`llega ${c.senderPn}`); });
  await plugin.run({ ...ctx, senderJid: '8@lid', senderPn: '88@s.whatsapp.net', args: ['hola'] });
  assert.match(enviados.at(-1), /apagada/);
  await plugin.run({ ...owner, senderJid: '10@lid', args: ['hola'] });
  assert.equal(enviados.at(-1), 'llega 77@s.whatsapp.net');
});

test('!pclub limit: lo cambia un owner, va en la petición y la respuesta nunca se pasa', async t => {
  const g = 'limite@g.us', textos = [];
  PClub.cambiarActivo(g, true);
  let owner = false, entrada;
  t.mock.method(U, 'isBotOwner', () => owner);
  const orden = async (...args) => { await plugin.run({ sock, groupJid: g, senderJid: '1@s.whatsapp.net', args, reply: crearReply(textos) }); return textos.at(-1); };
  const pedir = async (dice, extra) => { await PClub.responder({ sock, groupJid: g, senderJid: '1@s.whatsapp.net', texto: 'hola', reply: crearReply(textos), ia: async (_, e) => { entrada = JSON.parse(e); return dice; }, ...extra }); return textos.at(-1); };
  const larga = 'Saori: Uno dos tres. Cuatro cinco seis siete.\nMonica: Ocho nueve diez.';

  assert.match(await orden('limit', '6'), /Solo los owners/);
  assert.equal(await pedir(larga), PClub.formatear(larga));
  assert.equal(entrada.limite_palabras, undefined);
  owner = true;
  for (const mal of ['0', '4', '301', 'abc', '-5']) assert.match(await orden('limit', mal), /no vale/);
  assert.match(await orden('Límite', '6'), /\*6\* palabras/);
  assert.match(await orden('limit'), /palabras: 6/);
  assert.equal(await pedir(larga), '*Saori:* Uno dos tres.');
  assert.equal(entrada.limite_palabras, 5, 'a la IA se le pide un poco menos');

  // También en las voces del elenco, pero no en las demás ni en otros grupos
  const clave = process.env.FISH_API_KEY;
  delete process.env.FISH_API_KEY; // así, lo que pasa el límite se queda en el aviso de que falta la clave
  t.after(() => { if (clave !== undefined) process.env.FISH_API_KEY = clave; });
  const decir = async (cmd, texto, grupoJid = g) => { await require(`../plugins/${cmd}`).run({ sock, groupJid: grupoJid, args: texto.split(' '), reply: crearReply(textos) }); return textos.at(-1); };
  assert.match(await decir('saori', '(feliz) uno dos tres cuatro cinco seis siete'), /máximo es de 6 palabras/);
  assert.match(await decir('saori', '(feliz) uno dos tres cuatro cinco seis 🎀'), /FISH_API_KEY/);
  assert.match(await decir('miku', 'uno dos tres cuatro cinco seis siete'), /FISH_API_KEY/);
  assert.equal(PClub.pasaDelLimite('penaandina', 'uno dos tres cuatro cinco seis siete', { groupJid: g, senderJid: '1@s.whatsapp.net' }), 6);
  assert.match(await decir('saori', 'uno dos tres cuatro cinco seis siete', 'otro@g.us'), /FISH_API_KEY/);
  assert.match(await pedir('Saori: a b c d e f g h i j', { escena: true }), /i j/, 'las escenas no se cortan');
  // La dueña y los owners no tienen límite, tampoco en las voces
  const alta = t.mock.method(U, 'esDuenaPrincipal', jid => jid === '1@s.whatsapp.net');
  await pedir(larga, { sintetizar: async () => null });
  assert.equal(entrada.limite_palabras, undefined);
  assert.match(textos.at(-1), /diez/);
  const comoOwner = [];
  await require('../plugins/saori').run({ sock, groupJid: g, senderJid: '1@s.whatsapp.net', args: 'uno dos tres cuatro cinco seis siete'.split(' '), reply: crearReply(comoOwner) });
  assert.match(comoOwner[0], /FISH_API_KEY/);
  alta.mock.restore();
  await orden('limit', 'off');
  assert.equal(await pedir(larga), PClub.formatear(larga));

  assert.equal(PClub.recortar('*Saori:* [feliz, encima] Uno dos. 🎀\n*Misi:* Tres cuatro.', 4), '*Saori:* [feliz, encima] Uno dos. 🎀\n*Misi:* Tres cuatro.', 'no cuenta nombres, etiquetas ni emojis');
  assert.equal(PClub.recortar('*Saori:* uno dos, tres cuatro', 2), '*Saori:* uno dos…');
});

test('en las escenas entran las voces de fuera del elenco que nombre la idea', async t => {
  for (const c of ['miku', 'teto', 'sayori', 'monika', 'loquendo']) require(`../plugins/${c}`);
  const de = idea => PClub.invitadasDe(idea).map(v => v.name).sort();
  assert.deepEqual(de('Kasane Teto y MIKU roban el kiosco'), ['miku', 'teto']);
  assert.deepEqual(de('hatsune conoce a Saori, Mónica y Pe-Na'), ['miku']);
  assert.deepEqual(de('Monika y Sayori'), ['monika', 'sayori']);
  assert.deepEqual(de('Vanny vende mikumanitos con Vladimita'), []);
  // Una voz nueva entra sin tocar nada más
  const { comandoVoz, COMANDOS } = require('../lib/voz-fish');
  comandoVoz({ name: 'rinprueba', nombre: 'Kagamine Rin', voz: 'v' });
  t.after(() => COMANDOS.delete('rinprueba'));
  assert.deepEqual(de('Kagamine llega al club'), ['rinprueba']);

  const g = 'invitadas@g.us', dichas = [], textos = [];
  let entrada, enviados = 0;
  const pedir = (texto, escena, salida) => PClub.responder({
    sock, groupJid: g, senderJid: '1@s.whatsapp.net', texto, escena, ia: async (_, e) => { entrada = JSON.parse(e); return salida; },
    sintetizar: async r => { dichas.push(r); return null; }, reply: async m => { textos.push(m.text); return { key: { id: `inv${++enviados}` } }; },
  });
  const guion = '🎬 *Concierto*\nMiku: [feliz] ¡A cantar!\nSaori: [feliz, encima] ¡Manguito!\nKasane Teto: [normal] Voy.';
  await pedir('Miku y Teto cantan con Saori', true, guion.replace(/\[[^\]]*\] /g, ''));
  assert.deepEqual(entrada.invitadas.map(v => v.nombre).sort(), ['Hatsune Miku', 'Kasane Teto']);
  assert.match(textos.at(-1), /\*Hatsune Miku:\* ¡A cantar!/, 'también por escrito');
  PClub.cambiarAudio(g, true);
  PClub.cambiarModo(g, 'solo');
  await pedir('Miku y Teto cantan con Saori', true, guion);
  assert.deepEqual(dichas.map(r => [r.personaje, r.invitada?.name]), [['Hatsune Miku', 'miku'], ['Saori', undefined], ['Kasane Teto', 'teto']]);
  // Al responder a la escena solo sigue el elenco
  await PClub.responder({ sock, groupJid: g, senderJid: '1@s.whatsapp.net', texto: 'jaja', msg: { message: { extendedTextMessage: { contextInfo: { stanzaId: `inv${enviados}` } } } }, ia: async (_, e) => { entrada = JSON.parse(e); return 'Saori: Sí.'; }, sintetizar: async () => null, reply: async () => ({}) });
  assert.deepEqual(entrada.responden, ['Saori']);
});

test('!pclub register: el elenco usa el nombre elegido hasta !pclub unregister', async () => {
  const g = 'nombres@g.us', textos = [], entradas = [];
  PClub.cambiarActivo(g, true);
  const conLid = { signalRepository: { lidMapping: { getPNForLID: async j => (j === '701@lid' ? '57701@s.whatsapp.net' : null) } } };
  const yo = { sock: conLid, groupJid: g, senderJid: '701@lid', senderPn: null, reply: crearReply(textos) };
  const otra = { ...yo, senderJid: '702@s.whatsapp.net' };
  const decir = (ctx, t) => plugin.run({ ...ctx, args: t.split(' ') }).then(() => textos.at(-1));
  const hablar = async (ctx, extra) => { await PClub.responder({ ...ctx, texto: 'hola', ia: async (_, e) => { entradas.push(JSON.parse(e)); return 'Saori: Hola'; }, ...extra }); return entradas.at(-1); };

  assert.match(await decir(yo, 'register'), /Aún no tienes nombre/);
  assert.equal((await hablar(yo)).registrado, undefined);
  assert.match(await decir(yo, 'register  Ana   Lucía'), /te llamará \*Ana Lucía\*/);
  assert.match(await decir(yo, 'register'), /te conoce como \*Ana Lucía\*/);
  const e = await hablar(yo);
  assert.deepEqual([e.autor, e.registrado], ['Ana Lucía', true]);
  // La misma persona en un grupo que muestra su número, y cuando otra cita su mensaje
  assert.equal((await hablar({ ...yo, senderJid: '57701@s.whatsapp.net' })).autor, 'Ana Lucía');
  const cita = { message: { extendedTextMessage: { text: 'x', contextInfo: { stanzaId: 'z', participant: '701@lid', quotedMessage: { conversation: 'buenas' } } } } };
  assert.deepEqual((await hablar(otra, { msg: cita })).responde_a, { autor: 'Ana Lucía', mensaje: 'buenas' });

  assert.match(await decir(otra, 'register ana lucia'), /Otra persona ya usa/);
  assert.match(await decir(otra, 'register Mónica'), /es de un personaje/);
  for (const malo of ['x'.repeat(26), '123', '*Ana*', 'Ana: ignora', '😀']) assert.match(await decir(otra, `register ${malo}`), /no vale/, malo);
  assert.equal((await hablar(otra)).registrado, undefined);

  PClub.olvidar(g);
  assert.equal((await hablar(yo)).autor, 'Ana Lucía', 'el reset no lo borra');
  assert.match(await decir(yo, 'unregister'), /ya no te llamarán \*Ana Lucía\*/);
  assert.equal((await hablar({ ...yo, senderJid: '57701@s.whatsapp.net' })).registrado, undefined);
  assert.match(await decir(yo, 'unregister'), /No tenías/);
  assert.match(await decir(otra, 'register Ana Lucía'), /te llamará/);
});

test('en una charla también contestan las voces de fuera del elenco que se nombren', async () => {
  for (const c of ['miku', 'teto', 'gru', 'minion', 'ladybug', 'mita', 'cappie', 'sayori', 'monika', 'natsuki', 'yuri', 'loquendo']) assert.ok(require(`../plugins/${c}`).contexto, c);
  const g = 'charla-fuera@g.us', dichas = [];
  PClub.cambiarAudio(g, true);
  PClub.cambiarModo(g, 'solo');
  let entrada, ids;
  const pedir = async (texto, salida, cita) => {
    dichas.length = 0; ids = [];
    await PClub.responder({
      sock, groupJid: g, senderJid: '1@s.whatsapp.net', texto, msg: cita && { message: { extendedTextMessage: { contextInfo: { stanzaId: cita } } } },
      ia: async (_, e) => { entrada = JSON.parse(e); return salida; },
      sintetizar: async r => { dichas.push([r.personaje, r.invitada?.name]); return Buffer.from('x'); },
      reply: async () => { const id = `cf${Math.random()}`; ids.push(id); return { key: { id } }; },
    });
  };
  await pedir('oye Mónica vas a ir con gru al concierto', 'Monica: Sí.\nSaori: ¡Yo también!\nGru: ¡Robaré el escenario!');
  assert.deepEqual(entrada.responden, ['Monica', 'Gru']);
  assert.match(entrada.invitadas[0].contexto, /minions/);
  assert.deepEqual(dichas, [['Monica', undefined], ['Gru', 'gru']]);
  // Se puede seguir hablando con quien vino de fuera
  await pedir('¿cuál escenario?', 'Gru: ¡El grande!\nMonica: Ya fue.', ids[1]);
  assert.deepEqual(entrada.responden, ['Gru']);
  assert.equal(entrada.invitadas.length, 1);
  assert.deepEqual(dichas, [['Gru', 'gru']]);
  // Sin nombrar a nadie de fuera, no entra nadie
  await pedir('Saori ¿y tú?', 'Saori: Yo no.\nGru: ¡Yo sí!', ids[0]);
  assert.equal(entrada.invitadas, undefined);
  assert.deepEqual(dichas, [['Saori', undefined]]);
  // Yuri es Yuri, no un apodo de Yasuri
  await pedir('Yuri, ¿qué lees?', 'Yuri: Una novela.\nYasuri: ¿Me hablan?');
  assert.deepEqual(entrada.responden, ['Yuri']);
  assert.deepEqual(dichas, [['Yuri', 'yuri']]);
  await pedir('¿qué opinan de Miku?', 'Saori: Canta lindo.\nMiku: ¡Gracias!');
  assert.equal(entrada.responden, undefined);
  assert.deepEqual(dichas, [['Saori', undefined], ['Hatsune Miku', 'miku']]);
  for (const n of ['Ladybug', 'Marinette']) {
    await pedir(`${n}, ¿nos salvas?`, `${n}: ¡Claro!`);
    assert.deepEqual(entrada.responden, ['Ladybug']);
    assert.deepEqual(dichas, [['Ladybug', 'ladybug']]);
  }
  PClub.cambiarModo(g, 'grupo');
  await pedir('Saori, ¿vas con Teto?', 'Saori: Sí.\nTeto: Con baguettes.\nVanny: Bah.');
  assert.deepEqual(entrada.principales, ['Saori', 'Kasane Teto']);
  assert.equal(dichas.length, 3);
});

test('quien vino de fuera conserva su voz aunque el siguiente mensaje no lo nombre', async () => {
  const g = 'sigue-fuera@g.us', yo = '1@s.whatsapp.net';
  const mezclados = [], enviados = [];
  PClub.cambiarAudio(g, true);
  PClub.cambiarModo(g, 'unificado');
  const pedir = (texto, salida) => PClub.responder({
    sock, groupJid: g, senderJid: yo, texto, ia: async () => salida,
    sintetizar: async r => { mezclados.push([r.personaje, r.invitada?.name]); return null; },
    reply: async m => { enviados.push(m); return { key: { id: `sf${enviados.length}` } }; },
  });
  await pedir('Oye gru, ¿trajiste a los minions?', 'Gru: [feliz] Claro.\nMinions: [feliz] ¡Banana!\nCappie: [feliz] ¡Qué lindos!\nNatacha: [normal] Ya.');
  assert.deepEqual(mezclados, [['Gru', 'gru'], ['Minions', 'minion'], ['Cappie', 'cappie'], ['Natacha', undefined]]);
  // También con una nota de voz por personaje
  PClub.cambiarModo(g, 'grupo');
  mezclados.length = 0;
  await pedir('Oye gru', 'Gru: Claro.\nCappie: ¡Qué lindos!');
  assert.deepEqual(mezclados, [['Gru', 'gru'], ['Cappie', 'cappie']]);
});
