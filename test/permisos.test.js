const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

// Datos temporales: nunca se toca la carpeta .bot-data real
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-permisos-'));
process.env.BOT_DATA_DIR = dir;
delete process.env.BOT_TMP_DIR;
process.env.OWNER_PHRASE = 'Frase Secreta';
fs.writeFileSync(path.join(dir, 'owners.json'), '["900"]');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const U = require('../lib/utils');
const Add = require('../plugins/add');
const Eval = require('../plugins/eval');

const asentar = () => new Promise(r => setImmediate(r));
const nada = new Proxy({}, { get: () => () => undefined });

// index.js con un socket falso y sin plugins ni demás módulos
async function cargarIndex() {
  const sockets = [];
  const crearSocket = opciones => {
    const s = {
      opciones, ev: new EventEmitter(), user: { id: '1@s.whatsapp.net' },
      enviados: [], expulsados: [], consultas: 0, participantes: [],
      sendMessage: async (jid, contenido) => s.enviados.push({ jid, ...contenido }),
      groupMetadata: async () => { s.consultas++; return { participants: s.participantes }; },
      groupParticipantsUpdate: async (_g, jids) => { s.expulsados.push(...jids); return []; },
      signalRepository: { lidMapping: { getPNForLID: async () => null } },
    };
    sockets.push(s);
    return s;
  };
  const sincronizable = { sincronizar: async () => {}, iniciar: async () => {} };
  const deps = {
    fs: { readdirSync: () => [] },
    pino: () => ({}),
    '@whiskeysockets/baileys': {
      default: crearSocket, DisconnectReason: { loggedOut: 401 },
      useMultiFileAuthState: async () => ({ state: { creds: { registered: true } }, saveCreds() {} }),
      fetchLatestBaileysVersion: async () => ({ version: [] }),
    },
    './lib/utils': U,
    './lib/ruta-comandos': require('../lib/ruta-comandos'),
    './lib/reconexion': require('../lib/reconexion'),
    './lib/cachegrupos': require('../lib/cachegrupos'),
    './lib/subbot': sincronizable, './lib/stickerhash': sincronizable, './lib/imagehash': sincronizable,
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../index.js'), 'utf8'), {
    console, setTimeout, __dirname: path.join(__dirname, '..'),
    process: { env: { OWNER_PHRASE: process.env.OWNER_PHRASE } },
    require: id => deps[id] ?? (id.startsWith('./') ? nada : id === 'path' ? path : {}),
  });
  await asentar();
  return sockets;
}

const privado = async (sock, jid, texto) => {
  sock.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: jid }, message: { conversation: texto } }] });
  await asentar();
};

test('OWNER_PHRASE solo activa a la primera dueña y después se ignora en silencio', async () => {
  const [sock] = await cargarIndex();
  await privado(sock, '100@s.whatsapp.net', ' frase secreta ');
  assert.equal(U.esPrincipalReal('100@s.whatsapp.net'), true);
  assert.equal(sock.enviados.length, 1);

  await privado(sock, '666@s.whatsapp.net', 'Frase Secreta');
  await privado(sock, '100@s.whatsapp.net', 'Frase Secreta');
  assert.equal(sock.enviados.length, 1);
  assert.equal(U.isBotOwner('666@s.whatsapp.net'), false);
  assert.deepEqual([U.listarPrincipal(), U.listarRol('vip').map(v => v.num)], [['100'], ['900']]);
  assert.equal(U.isBotOwner('900@s.whatsapp.net'), true);
});

test('index pasa la caché a Baileys, respeta a quien pierde el admin y protege a la owner', async t => {
  t.mock.method(console, 'warn', () => {});
  const [sock] = await cargarIndex();
  sock.participantes = [{ id: '5@lid', admin: 'admin' }, { id: '9@lid', phoneNumber: '900@s.whatsapp.net' }];
  assert.equal(await U.isSenderAdmin(sock, 'g@g.us', '5@lid'), true);
  await sock.opciones.cachedGroupMetadata('g@g.us');
  assert.equal(sock.consultas, 1);

  sock.participantes = [{ id: '5@lid', admin: null }, sock.participantes[1]];
  sock.ev.emit('group-participants.update', { id: 'g@g.us', participants: [], action: 'demote' });
  assert.equal(await U.isSenderAdmin(sock, 'g@g.us', '5@lid'), false);

  await sock.groupParticipantsUpdate('g@g.us', ['9@lid', '5@lid'], 'remove');
  assert.deepEqual(sock.expulsados, ['5@lid']);
});

test('index reconecta tras una caída, pero no con 401, 403 ni 440', async t => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [codigo, total] of [[428, 2], [401, 1], [403, 1], [440, 1]]) {
    const sockets = await cargarIndex();
    const cierre = { connection: 'close', lastDisconnect: { error: { output: { statusCode: codigo } } } };
    sockets[0].ev.emit('connection.update', cierre);
    t.mock.timers.tick(2400);
    await asentar();
    sockets[0].ev.emit('connection.update', codigo === 428 ? cierre : {});
    t.mock.timers.tick(300_000);
    await asentar();
    assert.equal(sockets.length, total, `código ${codigo}`);
  }
});

test('!eval solo responde a la dueña principal', async () => {
  const ejecutar = async senderJid => {
    let texto;
    await Eval.run({ senderJid, senderPn: null, commandText: '!eval return 1 + 1', reply: m => { texto = m.text; } });
    return texto;
  };
  assert.equal(await ejecutar('100@s.whatsapp.net'), '2');
  assert.match(await ejecutar('900@s.whatsapp.net'), /Solo la dueña principal/);
  U.darRol('owner', ['800@s.whatsapp.net']);
  assert.match(await ejecutar('800@s.whatsapp.net'), /Solo la dueña principal/);
});

test('!add admite 5 números distintos y espera 60 s por grupo', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const consultas = [];
  const textos = [];
  const sock = {
    onWhatsApp: async (...jids) => { consultas.push(jids); return jids.map(jid => ({ jid, exists: true })); },
    groupParticipantsUpdate: async (_g, jids) => jids.map(() => ({ status: '200' })),
  };
  const add = (groupJid, ...args) => Add.run({ sock, groupJid, args, reply: m => textos.push(m.text) });

  await add('a@g.us', '1', '2', '3', '4', '5', '6');
  assert.match(textos.at(-1), /Máximo 5/);
  assert.equal(consultas.length, 0);

  await add('a@g.us', '1', '+1', '2', '3', '4', '5');
  assert.match(textos.at(-1), /Agregados: 5 de 5/);
  t.mock.timers.tick(59_999);
  await add('a@g.us', '7');
  assert.match(textos.at(-1), /Espera 1 s/);
  await add('b@g.us', '7');
  assert.equal(consultas.length, 2);
  t.mock.timers.tick(1);
  await add('a@g.us', '7');
  assert.equal(consultas.length, 3);
});
