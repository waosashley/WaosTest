require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const U = require('../lib/utils');
const Subbot = require('../lib/subbot');
const Business = require('../lib/parche-business');
const plugin = require('../plugins/code');

U.activarDuenaPrincipal('111@s.whatsapp.net', '222@lid');
const ORIGINAL = `
        platform: config.browser[1].toLocaleLowerCase().includes('android')
            ? P.ANDROID
            : P.WEB,
    if (platformType === 'ANDROID') {
`;
const archivo = texto => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'biz-')), 'v.js'); fs.writeFileSync(f, texto); return f; };

test('el cambio de la librería se aplica una sola vez y no toca un archivo que no reconoce', () => {
  const f = archivo(ORIGINAL);
  assert.ok(Business.aplicar(f));
  const una = fs.readFileSync(f, 'utf8');
  assert.match(una, /includes\('business'\)[^]*SMB_ANDROID[^]*includes\('android'\)[^]*P\.ANDROID[^]*P\.WEB/);
  assert.ok(Business.aplicar(f));
  assert.equal(fs.readFileSync(f, 'utf8'), una);
  const raro = archivo('otra cosa');
  assert.equal(Business.aplicar(raro), false);
  assert.equal(fs.readFileSync(raro, 'utf8'), 'otra cosa');
  const instalada = path.join(__dirname, '../node_modules/@whiskeysockets/baileys/lib/Utils/validate-connection.js');
  assert.ok(Business.parchear(fs.readFileSync(instalada, 'utf8')), 'la versión instalada se reconoce');
});

test('!code vincula normal, !code business como Business, y nada más borra la sesión', async t => {
  const pedidos = [];
  t.mock.method(Subbot, 'vincular', async (...a) => { pedidos.push(a); return 'ABCD-1234'; });
  const code = async (args, quien = '111@s.whatsapp.net') => {
    const dicho = [];
    await plugin.run({ groupJid: quien, senderJid: quien, senderPn: null, args, reply: async c => dicho.push(c.text) });
    return dicho[0];
  };
  Business.aplicar(archivo(ORIGINAL));
  assert.match(await code([]), /ABCD-1234/);
  assert.match(await code(['Business']), /\(Business\).*ABCD-1234/);
  assert.deepEqual(pedidos, [['111', false], ['111', 'business']]);
  assert.match(await code(['bussines']), /Uso/);
  assert.equal(await code(['business'], '333@s.whatsapp.net'), undefined);
  Business.aplicar(archivo('otra cosa'));
  assert.match(await code(['business']), /no está disponible/);
  assert.equal(pedidos.length, 2);
});
