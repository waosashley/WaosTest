const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const Ruta = require('../lib/ruta-comandos');

function cargar() {
  const datos = new Map();
  const enviados = [];
  const perfiles = [];
  const sock = {
    user: { id: '100@s.whatsapp.net' },
    ev: new EventEmitter(),
    sendMessage: async (chat, mensaje) => enviados.push({ chat, mensaje }),
    profilePictureUrl: async jid => {
      perfiles.push(jid);
      throw new Error('Sin foto');
    },
  };
  const U = {
    userNum: jid => jid?.split(/[@:]/)[0],
    isBotOwner: (...jids) => jids.includes('200@s.whatsapp.net'),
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
  function modulo(archivo, dependencias) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require.resolve(archivo), 'utf8'), {
      module, __dirname, console, Buffer,
      require: id => dependencias[id] ?? require(id),
    });
    return module.exports;
  }
  const usuarios = modulo('../lib/subusuarios', { './utils': U });
  const sub = modulo('../plugins/sub', { '../lib/utils': U, '../lib/subusuarios': usuarios });
  const lib = modulo('../lib/subbot', {
    fs: { readFileSync: () => '{"registered":true}' },
    pino: () => ({}),
    '@whiskeysockets/baileys': {
      default: () => sock,
      useMultiFileAuthState: async () => ({ state: { creds: { registered: true } }, saveCreds() {} }),
      fetchLatestBaileysVersion: async () => ({ version: [] }),
    },
    './utils': U,
    './only': { hayEspejo: () => false },
    './nombres': { registrar() {} },
    './subusuarios': usuarios,
    './reaccion': { seguimiento: () => ({ marcarFallo() {}, terminar() {} }) },
    './stickermeta': { instalarMetadatosStickers() {} },
    './ruta-comandos': Ruta,
    './botbans': { bloqueado: () => false },
    './banbot': { buscar: () => false },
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
  return { sock, enviados, perfiles, usuarios, sub, subbot, lib, cargarQc };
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
