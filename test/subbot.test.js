const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const Ruta = require('../lib/ruta-comandos');

function cargar({ espejo = false, silencios = [] } = {}) {
  const datos = new Map();
  datos.set('botMutes.json', silencios);
  let ahora = Date.now();
  const enviados = [];
  const perfiles = [];
  const registros = [];
  const reenvios = [];
  const sock = {
    user: { id: '100@s.whatsapp.net' },
    ev: new EventEmitter(),
    groupMetadata: async () => ({ participants: [] }),
    groupParticipantsUpdate: async () => [],
    sendMessage: async (chat, mensaje) => enviados.push({ chat, mensaje }),
    profilePictureUrl: async jid => {
      perfiles.push(jid);
      throw new Error('Sin foto');
    },
  };
  const U = {
    userNum: jid => jid?.split(/[@:]/)[0],
    isBotOwner: (...jids) => jids.includes('200@s.whatsapp.net'),
    esDuenaPrincipal: (...jids) => jids.includes('200@s.whatsapp.net'),
    isSenderAdmin: async () => true,
    loadJSON: (archivo, defecto) => datos.get(archivo) ?? defecto,
    saveJSON: (archivo, valor) => datos.set(archivo, valor),
    jidsDeUsuario: async (_sock, jid) => [jid],
    aPrefijo: texto => texto,
    normalizarComando: texto => texto,
    getPrefix: () => '!',
    getSenderJid: msg => msg.key.participant,
    getMentionedJid: msg => msg.message.extendedTextMessage.contextInfo.mentionedJid?.[0],
    comunidadDe: async () => null,
    blockedCmds: {},
    esPrincipalReal: (...jids) => jids.includes('200@s.whatsapp.net'),
  };
  function modulo(archivo, dependencias, globals = {}) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require.resolve(archivo), 'utf8'), {
      module, __dirname, console, Buffer,
      require: id => dependencias[id] ?? require(id),
      ...globals,
    });
    return module.exports;
  }
  const usuarios = modulo('../lib/subusuarios', { './utils': U });
  const recargarBMutes = () => modulo('../lib/bmutes', { './utils': U }, { Date: { now: () => ahora } });
  const bmutes = recargarBMutes();
  const mutes = modulo('../lib/mutes', { './utils': U });
  const bmute = modulo('../plugins/bmute', {
    '../lib/utils': U, '../lib/bmutes': bmutes, '../lib/mutes': mutes,
  });
  const sub = modulo('../plugins/sub', { '../lib/utils': U, '../lib/subusuarios': usuarios });
  const topdf = modulo('../plugins/topdf', { '../lib/utils': U, '../lib/ruta-comandos': Ruta }, { setTimeout, clearTimeout });
  const lib = modulo('../lib/subbot', { '../plugins/topdf': topdf, './acceso': modulo('../lib/acceso', { './utils': U, './ruta-comandos': require('../lib/ruta-comandos') }),
    fs: { readFileSync: () => '{"registered":true}' },
    pino: () => ({}),
    '@whiskeysockets/baileys': {
      default: () => sock,
      useMultiFileAuthState: async () => ({ state: { creds: { registered: true } }, saveCreds() {} }),
      fetchLatestBaileysVersion: async () => ({ version: [] }),
    },
    './utils': U,
    './only': { hayEspejo: () => espejo, reenviarGrupo: async (_principal, msg) => reenvios.push(msg) },
    './nombres': { registrar: (...args) => registros.push(args) },
    './bmutes': bmutes,
    './subusuarios': usuarios,
    './reaccion': { seguimiento: () => ({ marcarFallo() {}, terminar() {} }) },
    './stickermeta': { instalarMetadatosStickers() {} },
    './ruta-comandos': Ruta,
    './botbans': { bloqueado: () => false },
    './reconexion': require('../lib/reconexion'),
    './cachegrupos': require('../lib/cachegrupos'),
    './banbot': { buscar: () => false },
    './verunavez': { registrar: () => false },
  });
  const subbot = modulo('../plugins/subbot', {
    '../lib/utils': U, '../lib/subbot': lib, '../lib/subusuarios': usuarios, './sub': sub,
  });
  function cargarQc(audio) {
    const nombres = [];
    const webp = Buffer.from('webp');
    const qc = modulo('../plugins/qc', {
      fs: {
        writeFileSync() {}, mkdirSync() {}, rmSync() {}, readFileSync: () => webp,
      },
      child_process: {
        execFile: (_cmd, _args, ...opciones) => opciones.at(-1)(null, { stdout: Buffer.alloc(56) }),
      },
      sharp: () => ({ png: () => ({ toFile: async () => {} }) }),
      '../lib/utils': { ...U, TMP_DIR: '/tmp', audioExtFromMime: () => '.ogg', sha256Hex: () => 'hash' },
      '../lib/nombres': { obtener: async (_sock, jid) => { nombres.push(jid); return 'Contacto'; } },
      '../lib/economy': {},
      '../lib/audiosticker': {
        enviarStickerConAudio: async (s, chat, _msg, sticker, ogg) => s.sendMessage(chat, { sticker, ogg }),
        guardarOggPorContenido() {},
      },
      './sa': {
        tmpPath: ext => `/tmp/qc${ext}`, borrar() {},
        descargar: async citado => { assert.equal(citado, audio); return Buffer.from('raw'); },
        convertirAOgg: async raw => ({ ogg: raw, seconds: 1 }),
        reemplazarExifEnWebp: sticker => sticker,
        LIMITE_WEBP: 1024,
      },
    });
    return { qc, nombres, webp };
  }
  return { topdf, sock, enviados, perfiles, usuarios, sub, subbot, lib, cargarQc, bmutes, bmute, registros, reenvios,
    recargarBMutes, avanzar: ms => { ahora += ms; } };
}

test('subbot add y list administran la misma lista global que !sub', async () => {
  const { subbot, sub, usuarios } = cargar();
  const respuestas = [];
  const ctx = {
    groupJid: 'grupo@g.us', senderJid: '123@lid', senderPn: '200@s.whatsapp.net',
    getTarget: () => '300@lid', reply: mensaje => respuestas.push(mensaje),
  };
  await subbot.run({ ...ctx, args: ['list'] });
  assert.match(respuestas.at(-1).text, /Nadie más/);
  await subbot.run({ ...ctx, args: ['add'] });
  assert.equal(usuarios.autorizado(['300@lid']), '300');
  assert.equal(respuestas.at(-1).mentions[0], '300@lid');
  await sub.run({ ...ctx, args: ['list'] });
  assert.match(respuestas.at(-1).text, /• 300/);
  await subbot.run({ ...ctx, args: ['add'], getTarget: () => null });
  assert.match(respuestas.at(-1).text, /!subbot add @usuario/);
  await subbot.run({ ...ctx, args: ['list'], senderPn: null, isAdmin: true });
  assert.match(respuestas.at(-1).text, /Solo la dueña/);
});

test('el subbot responde a la dueña en grupo aunque no esté en la lista de acceso', async () => {
  const { sock, enviados, subbot, lib } = cargar();
  await lib.iniciar(new Map([['subbot', subbot]]));
  const [procesar] = sock.ev.listeners('messages.upsert');
  const chat = 'grupo@g.us';
  const ejecutar = (text, contextInfo = {}, participantAlt = '200@s.whatsapp.net') => procesar({
    type: 'notify',
    messages: [{
      key: { remoteJid: chat, participant: '123@lid', participantAlt },
      message: { extendedTextMessage: { text, contextInfo } },
    }],
  });
  await ejecutar('!subbot add', { participant: '300@lid' });
  assert.equal(enviados.at(-1).chat, chat);
  assert.match(enviados.at(-1).mensaje.text, /@300 ya puede usar/);
  await ejecutar('!subbot list');
  assert.match(enviados.at(-1).mensaje.text, /• 300/);
  const total = enviados.length;
  await ejecutar('!subbot list', {}, '300@lid');
  assert.equal(enviados.length, total);
});

test('la dueña y los owners usan !pclub y las voces en el subbot sin estar en su lista', async () => {
  const { sock, enviados, lib } = cargar();
  const responde = (name, extra) => ({ name, public: true, ...extra, run: async ({ reply }) => { await reply({ text: name }); await reply({ audio: name }); } });
  await lib.iniciar(new Map([
    ['pclub', responde('pclub', { ownersSiempre: true })], ['saori', responde('saori', { ownersSiempre: true })], ['otro', responde('otro')],
  ]));
  const [procesar] = sock.ev.listeners('messages.upsert');
  const ejecutar = async (conversation, participantAlt) => {
    enviados.length = 0;
    await procesar({ type: 'notify', messages: [{ key: { remoteJid: 'grupo@g.us', participant: '123@lid', participantAlt }, message: { conversation } }] });
    return enviados.map(e => e.mensaje.text || `audio ${e.mensaje.audio}`);
  };
  assert.deepEqual(await ejecutar('!pclub hola', '200@s.whatsapp.net'), ['pclub', 'audio pclub']);
  assert.deepEqual(await ejecutar('!saori hola', '200@s.whatsapp.net'), ['audio saori'], 'en las voces solo sale el audio');
  assert.deepEqual(await ejecutar('!otro', '200@s.whatsapp.net'), [], 'los demás comandos siguen pidiendo la lista');
  assert.deepEqual(await ejecutar('!pclub hola', '300@s.whatsapp.net'), []);
});

test('!jam y !jam2 en el subbot: los owners con avisos; los de la lista, solo !jam2 y solo el resultado', async () => {
  const { sock, enviados, lib, usuarios } = cargar();
  const jam = require('../plugins/jam'), jam2 = require('../plugins/jam2');
  const falso = ({ name, public: p, privado, enPrivado, subbotPublic, ownersSiempre }) => ({ name, public: p, privado, enPrivado, subbotPublic, ownersSiempre, run: async ({ reply }) => { await reply({ text: name }); await reply({ video: name }); } });
  await lib.iniciar(new Map([['jam', falso(jam)], ['jam2', falso(jam2)]]));
  const [procesar] = sock.ev.listeners('messages.upsert');
  const ejecutar = async (conversation, participantAlt, fromMe = false) => {
    enviados.length = 0;
    await procesar({ type: 'notify', messages: [{ key: { remoteJid: 'grupo@g.us', participant: participantAlt, participantAlt, fromMe }, message: { conversation } }] });
    return enviados.map(e => e.mensaje.text || `video ${e.mensaje.video}`);
  };
  for (const c of ['jam', 'jam2']) {
    assert.deepEqual(await ejecutar(`!${c} saori`, '200@s.whatsapp.net'), [c, `video ${c}`]);
    assert.deepEqual(await ejecutar(`!${c} saori`, '100@s.whatsapp.net', true), [c, `video ${c}`], 'desde el número del subbot');
    assert.deepEqual(await ejecutar(`!${c} saori`, '300@s.whatsapp.net'), [], 'quien no está en la lista, nada');
  }
  usuarios.agregar(['300']);
  assert.deepEqual(await ejecutar('!jam saori', '300@s.whatsapp.net'), [], '!jam gasta saldo');
  assert.deepEqual(await ejecutar('!jam2 saori', '300@s.whatsapp.net'), ['video jam2']);
});

test('!topdf multi en el subbot: números, «listo» y pie de foto, en grupos y en privado', async () => {
  const { sock, enviados, lib, topdf, usuarios } = cargar();
  usuarios.agregar(['300']);
  await lib.iniciar(new Map([['topdf', topdf]]));
  const [procesar] = sock.ev.listeners('messages.upsert');
  const manda = async (chat, quien, message) => {
    enviados.length = 0;
    const key = quien ? { remoteJid: chat, participant: quien } : { remoteJid: chat, fromMe: true };
    await procesar({ type: 'notify', messages: [{ key, message }] });
    return enviados.map(e => e.mensaje.text || Object.keys(e.mensaje)[0]);
  };
  for (const [chat, quien] of [['grupo@g.us', '300@lid'], ['500@s.whatsapp.net', null]]) {
    assert.deepEqual(await manda(chat, quien, { conversation: 'listo' }), [], 'sin sesión no contesta');
    assert.match((await manda(chat, quien, { conversation: '!topdf multi fotos' }))[0], /fotos\.pdf/);
    assert.match((await manda(chat, quien, { conversation: 'listo' }))[0], /Aún no hay imágenes/);
    const citada = { imageMessage: { fileLength: 99e6 } };
    assert.match((await manda(chat, quien, { extendedTextMessage: { text: '1', contextInfo: { quotedMessage: citada } } }))[0], /pesa demasiado/);
    assert.match((await manda(chat, quien, { imageMessage: { ...citada.imageMessage, caption: '!topdf otra' } }))[0], /pesa demasiado/, 'el pie de foto cuenta');
    assert.match((await manda(chat, quien, { conversation: '!topdf cancelar' }))[0], /cancelado/);
  }
  assert.deepEqual(await manda('grupo@g.us', '999@lid', { conversation: '!topdf multi x' }), [], 'quien no está en la lista, no');
});

test('qc de audio respeta la mención de un usuario autorizado solo en el subbot', async () => {
  const { sock, enviados, perfiles, usuarios, lib, cargarQc } = cargar();
  const audio = { mimetype: 'audio/ogg' };
  const { qc, nombres, webp } = cargarQc(audio);
  const chat = 'grupo@g.us';
  const usuario = '300@lid';
  const mencionado = '400@lid';
  const autor = sock.user.id;
  usuarios.agregar(['300']);
  await lib.iniciar(new Map([['qc', qc]]));
  const [procesar] = sock.ev.listeners('messages.upsert');
  const crearMsg = mencion => ({
    key: { remoteJid: chat, participant: usuario },
    message: { extendedTextMessage: {
      text: mencion ? '!qc @400' : '!qc',
      contextInfo: { participant: autor, quotedMessage: { audioMessage: audio }, mentionedJid: mencion ? [mencionado] : [] },
    } },
  });
  const msg = crearMsg(true);
  await procesar({ type: 'notify', messages: [msg, crearMsg(false)] });
  await qc.run({ sock, msg, groupJid: chat, senderJid: usuario, args: ['@400'], getTarget: () => mencionado });
  assert.deepEqual(nombres, [mencionado, autor, autor]);
  assert.deepEqual(perfiles, nombres);
  assert.deepEqual(enviados, Array.from({ length: 3 }, () => ({
    chat, mensaje: { sticker: webp, ogg: Buffer.from('raw') },
  })));
});

test('bmute solo permite owners y persiste el silencio global para ambos JID de WhatsApp', async () => {
  const { sock, bmute, bmutes, recargarBMutes } = cargar();
  sock.signalRepository = { lidMapping: { getPNForLID: async () => '55555@s.whatsapp.net' } };
  const respuestas = [];
  const ctx = {
    sock, senderJid: '201@lid', senderPn: '200@s.whatsapp.net',
    getTarget: () => '300@lid', reply: contenido => respuestas.push(contenido.text),
  };
  await bmute.run({ ...ctx, senderPn: null, isAdmin: true });
  assert.match(respuestas.at(-1), /Solo los owners/);
  await bmute.run({ ...ctx, getTarget: () => '200@s.whatsapp.net' });
  assert.match(respuestas.at(-1), /no puedes.*owner/i);
  assert.equal(bmutes.silenciado('300@lid'), false);

  await bmute.run(ctx);
  const reiniciado = recargarBMutes();
  assert.equal(reiniciado.ignorarMensaje({ key: { remoteJid: '55555:2@s.whatsapp.net' } }), true);
  assert.equal(reiniciado.ignorarMensaje({ key: { remoteJid: 'g@g.us', participantAlt: '300@lid' } }), true);
  assert.equal(reiniciado.ignorarMensaje({ key: { remoteJid: '300@lid', fromMe: true } }), false);
  assert.equal(reiniciado.ignorarMensaje({ key: { remoteJid: '300@s.whatsapp.net' } }), false);

  await bmute.run({ ...ctx, command: 'bunmute', getTarget: null, args: ['+55555'] });
  assert.equal(bmutes.silenciado('300@lid', '55555@s.whatsapp.net'), false);
  assert.equal(recargarBMutes().silenciado('300@lid'), false);
});

test('el subbot ignora a un usuario con bmute antes de ejecutar comandos, guardar nombres o reenviar', async () => {
  const { sock, lib, usuarios, bmutes, registros, reenvios } = cargar({ espejo: true });
  let comandos = 0;
  usuarios.agregar(['300', '301']);
  await lib.iniciar(new Map([['demo', { name: 'demo', public: true, run: () => { comandos++; } }]]));
  const [procesar, nombres] = sock.ev.listeners('messages.upsert');
  bmutes.mutear(['300@lid']);
  const mensaje = (key, text = '!demo') => ({ key, message: { conversation: text } });
  const batch = { type: 'notify', messages: [
    mensaje({ remoteJid: 'a@g.us', participant: '300@lid' }),
    mensaje({ remoteJid: 'b@g.us', participant: '300@lid' }, 'Hola'),
    mensaje({ remoteJid: '300@lid' }),
    mensaje({ remoteJid: 'a@g.us', participant: '301@lid' }),
  ] };
  nombres(batch);
  await procesar(batch);
  assert.equal(comandos, 1);
  assert.equal(registros.length, 1);
  assert.equal(reenvios.length, 1);
  assert.equal(reenvios[0].key.participant, '301@lid');
});

test('el subbot cede !pin al principal si comparte grupo y muestra el resultado en los demás grupos', async () => {
  const { sock, enviados, usuarios, lib } = cargar();
  usuarios.agregar(['300']);
  const principal = {
    user: { id: '200:3@s.whatsapp.net' },
    groupMetadata: async jid => ({ participants: jid === 'compartido@g.us'
      ? [{ id: '999@lid', phoneNumber: '200@s.whatsapp.net' }] : [] }),
  };
  const plugin = { name: 'pin', public: true, run: async ({ reply, args }) => {
    if (args[0] === 'vacio') return reply({ text: '❌ No encontré imágenes.' });
    const album = await reply({ album: { expectedImageCount: 2 } });
    await reply({ image: Buffer.from('foto'), albumParentKey: album?.key });
  } };
  sock.sendMessage = async (chat, mensaje) => {
    enviados.push({ chat, mensaje });
    return { key: { id: 'album' } };
  };
  await lib.iniciar(new Map([['pin', plugin]]), () => principal);
  const [procesar] = sock.ev.listeners('messages.upsert');
  const ejecutar = (chat, consulta) => procesar({ type: 'notify', messages: [{
    key: { remoteJid: chat, participant: '300@lid' },
    message: { conversation: `!pin ${consulta}` },
  }] });
  await ejecutar('compartido@g.us', 'flores');
  assert.equal(enviados.length, 0);
  await ejecutar('otro@g.us', 'vacio');
  await ejecutar('otro@g.us', 'flores');
  assert.deepEqual(enviados.map(({ mensaje }) => mensaje), [
    { text: '❌ No encontré imágenes.' },
    { album: { expectedImageCount: 2 } },
    { image: Buffer.from('foto'), albumParentKey: { id: 'album' } },
  ]);
});

test('bmute con duración expira tras reiniciar y respeta los silencios permanentes anteriores', async () => {
  const { sock, bmute, bmutes, avanzar, recargarBMutes } = cargar({ silencios: [['400@lid']] });
  sock.signalRepository = { lidMapping: { getPNForLID: async () => '55555@s.whatsapp.net' } };
  const respuestas = [];
  const ctx = { sock, senderJid: '200@s.whatsapp.net', reply: ({ text }) => respuestas.push(text) };
  const msg = { message: { extendedTextMessage: { contextInfo: { participant: '300@lid' } } } };

  for (const invalida of ['0s', 'abc', '999999999999999999999d']) {
    await bmute.run({ ...ctx, msg, args: [invalida] });
    assert.match(respuestas.at(-1), /Duración inválida/);
    assert.equal(bmutes.silenciado('300@lid'), false);
  }
  await bmute.run({ ...ctx, msg, args: ['10s'] });
  assert.match(respuestas.at(-1), /por 10s/);
  assert.equal(bmutes.silenciado('300@lid'), true);
  avanzar(9_999);
  const reiniciado = recargarBMutes();
  assert.equal(reiniciado.silenciado('55555@s.whatsapp.net'), true);
  avanzar(1);
  assert.equal(bmutes.silenciado('300@lid'), false);
  assert.equal(reiniciado.silenciado('55555@s.whatsapp.net'), false);
  assert.equal(reiniciado.silenciado('400@lid'), true);

  await bmute.run({ ...ctx, getTarget: () => '300@lid', args: ['@300', '5m'] });
  assert.match(respuestas.at(-1), /por 5m/);
  await bmute.run({ ...ctx, command: 'bunmute', args: ['+55555'] });
  assert.equal(recargarBMutes().silenciado('300@lid'), false);
});

test('scustom redirige las menciones a la dueña hacia quien escribió el comando', async () => {
  const module = { exports: {} };
  const ruta = require.resolve('../plugins/stickercustom');
  const perfiles = [];
  const consultas = [];
  const argumentos = [];
  const U = {
    esPrincipalVerdadera: (...jids) => jids.includes('200@s.whatsapp.net'),
    isBotOwner: () => true,
    getMentionedJid: msg => msg.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0],
  };
  vm.runInNewContext(fs.readFileSync(ruta, 'utf8'), {
    module,
    require(id) {
      if (id === '../lib/utils') return U;
      if (id === '../lib/nombres') return { variantesMexico: () => [] };
      if (id === '../lib/stickercustom') return { personajeDe: (_s, objetivo) => perfiles.push(objetivo) };
      if (id === '../lib/globo') return (_cmd, _plantilla, { prepararPlantilla }) => ({
        run: ({ sock, args }) => {
          argumentos.push(Array.from(args));
          return prepararPlantilla({ sock });
        },
      });
      return require(id);
    },
  });
  const sock = {
    groupMetadata: async () => ({ participants: [{ id: '300@lid', phoneNumber: '200@s.whatsapp.net' }] }),
  };
  const sockPrincipal = { signalRepository: { lidMapping: { getPNForLID: async jid => {
    consultas.push(jid);
    return { '300@lid': '200@s.whatsapp.net', '400@lid': '500@s.whatsapp.net' }[jid];
  } } } };
  const textos = [];
  const ctx = { sock, groupJid: 'grupo@g.us', senderJid: '400@lid', reply: ({ text }) => textos.push(text) };
  const ejecutar = (jid, opts) => module.exports.run({
    ...ctx, args: ['@usuario', 'texto'],
    msg: { message: { extendedTextMessage: { contextInfo: { mentionedJid: [jid] } } } },
    ...opts,
  });

  await ejecutar('200@s.whatsapp.net');
  await ejecutar('300@lid');
  await ejecutar('300:2@lid', { sockPrincipal, subbot: true });
  assert.equal(textos.length, 0);
  assert.deepEqual(perfiles, ['400@lid', '400@lid', '400@lid']);
  assert.deepEqual(argumentos, [['texto'], ['texto'], ['texto']]);
  assert.deepEqual(consultas, ['300@lid']);

  await ejecutar('999@lid', { sockPrincipal });
  assert.match(textos.at(-1), /No pude verificar/);
  await ejecutar('500@s.whatsapp.net', { sockPrincipal: {
    signalRepository: { lidMapping: { getLIDForPN: async () => '400@lid' } },
  } });
  await ejecutar(null, { sockPrincipal, senderJid: '300@lid', senderPn: '200@s.whatsapp.net', args: ['yo', 'texto'] });
  assert.deepEqual(perfiles.slice(3), ['500@s.whatsapp.net', '300@lid']);
});
