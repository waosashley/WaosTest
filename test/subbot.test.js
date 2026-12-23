const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const Ruta = require('../lib/ruta-comandos');

function cargar() {
  const datos = new Map();
  const enviados = [];
  const sock = {
    user: { id: '100@s.whatsapp.net' },
    ev: new EventEmitter(),
    sendMessage: async (chat, mensaje) => enviados.push({ chat, mensaje }),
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
  };
  function modulo(archivo, dependencias) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require.resolve(archivo), 'utf8'), {
      module, __dirname, console,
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
    './botbans': {},
    './banbot': {},
  });
  const subbot = modulo('../plugins/subbot', {
    '../lib/utils': U, '../lib/subbot': lib, '../lib/subusuarios': usuarios, './sub': sub,
  });
  return { sock, enviados, usuarios, sub, subbot, lib };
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
