const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Datos temporales: nunca se toca la carpeta .bot-data real
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-roles-'));
process.env.BOT_DATA_DIR = dir;
delete process.env.BOT_TMP_DIR;
fs.writeFileSync(path.join(dir, 'principal.json'), '["100"]');
fs.writeFileSync(path.join(dir, 'vips.json'), '["200"]'); // owners ya guardados
fs.writeFileSync(path.join(dir, 'owners.json'), '["300"]'); // VIP ya guardados
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const U = require('../lib/utils');
const plugins = new Map(require('../plugins/owner').flatMap(p => [p.name, ...p.aliases].map(n => [n, p])));
const Staff = require('../plugins/staff');

const pn = num => `${num}@s.whatsapp.net`;
// La persona 5xx tiene el LID 95xx
const sock = {
  signalRepository: { lidMapping: {
    getLIDForPN: async jid => (/^5\d\d@/.test(jid) ? `9${jid.split('@')[0]}@lid` : null),
    getPNForLID: async jid => (/^95\d\d@/.test(jid) ? pn(jid.slice(1, 4)) : null),
  } },
  onWhatsApp: async jid => (jid.startsWith('52155') ? [{ exists: true, jid }] : []),
};
// Ejecuta un comando como `quien`, mencionando a `mencion` si se indica
async function run(texto, { quien = pn(100), mencion = null } = {}) {
  const [command, ...args] = texto.split(' ');
  let respuesta;
  await plugins.get(command).run({
    sock, command, args, senderJid: quien, senderPn: null, getTarget: () => mencion,
    msg: { message: { extendedTextMessage: { contextInfo: { mentionedJid: mencion ? [mencion] : [] } } } },
    reply: m => { respuesta = m.text; },
  });
  return respuesta;
}

test('un owner tiene privilegios de dueña y un VIP no, también con los datos ya guardados', async () => {
  assert.equal(U.esDuenaPrincipal(pn(200)), true);
  assert.equal(U.esDuenaPrincipal(pn(300)), false);
  assert.equal(U.isBotOwner(pn(300)), true);
  assert.match(await run('vip add @501', { quien: pn(300), mencion: pn(501) }), /Solo la dueña principal, los testers y los owners/);
  assert.match(await run('vip add @501', { quien: pn(200), mencion: pn(501) }), /ahora es VIP permanente/);
  assert.match(await run('vip del @501', { mencion: pn(501) }), /ya no es VIP/);
});

test('dar un rol sustituye al anterior, y quitarlo vale para el número y el LID', async () => {
  await run('vip add @9510', { mencion: '9510@lid' });
  assert.equal(U.isBotOwner(pn(510)), true);
  assert.match(await run('owner add @510', { mencion: pn(510) }), /ahora es owner permanente.*Antes era VIP/s);
  assert.deepEqual(U.rolDe('9510@lid'), { rol: 'owner', restanteMs: null });
  assert.match(await run('owner add @510', { mencion: pn(510) }), /ya es owner permanente/);
  assert.match(await run('vip add @510 1h', { mencion: pn(510) }), /ya es owner permanente/);
  assert.match(await run('vip del @510', { mencion: pn(510) }), /no es VIP, es owner.*!owner del/);
  assert.match(await run('owner remove @510', { mencion: pn(510) }), /ya no es owner/);
  assert.equal(U.isBotOwner(pn(510), '9510@lid'), false);
  assert.match(await run('owner del @510', { mencion: pn(510) }), /no es owner/);
});

test('los roles temporales caducan, se pueden quitar y no permiten gestionar roles', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await run('vip add @520', { mencion: pn(520) });
  assert.match(await run('owner add @520 1h', { mencion: pn(520) }), /owner durante 1h/);
  assert.equal(U.esDuenaPrincipal(pn(520)), true);
  assert.match(await run('owner add @520', { quien: pn(520), mencion: pn(520) }), /owners permanentes/);
  t.mock.timers.tick(60 * 60 * 1000);
  assert.equal(U.rolDe(pn(520)).rol, 'vip');

  await run('addviptemp @521 1d', { mencion: pn(521) });
  assert.equal(U.isBotOwner(pn(521)), true);
  assert.match(await run('delvip @521', { mencion: pn(521) }), /ya no es VIP/);
  assert.equal(U.isBotOwner(pn(521)), false);
});

test('un tiempo mal escrito no da un rol permanente y la dueña está protegida', async () => {
  assert.match(await run('vip add @530 5x', { mencion: pn(530) }), /No entiendo "5x"/);
  assert.match(await run('addownertemp @530', { mencion: pn(530) }), /<tiempo>/);
  assert.equal(U.rolDe(pn(530)), null);
  assert.match(await run('owner del @100', { quien: pn(200), mencion: pn(100) }), /es la dueña principal/);
  assert.match(await run('owner'), /Uso:/);
});

test('acepta un número escrito', async () => {
  assert.match(await run('vip add 5215512345678 1h'), /@5215512345678 ahora es VIP durante/);
  assert.match(await run('vip del +5215512345678'), /ya no es VIP/);
  assert.match(await run('vip add 4915112345678'), /no tiene WhatsApp/);
});

test('!staff y las listas muestran a cada persona una vez en su rol', async () => {
  await run('owner add @540 1h', { mencion: pn(540) });
  let texto;
  await Staff.run({ sock, senderJid: pn(100), reply: m => { texto = m.text; } });
  assert.match(texto, /Dueña principal:\*\n1\. 100\n/);
  assert.match(texto, /Owners:\*\n1\. 200\n2\. 540 — temporal, quedan [^\n]+\n\n/);
  assert.match(texto, /VIP:\*\n1\. 300\n2\. 520$/);
  assert.match(await run('vip list'), /1\. 300\n2\. 520$/);
});

test('un tester usa los comandos exclusivos, pero solo la dueña principal gestiona testers', async t => {
  assert.match(await run('tester add @550', { quien: pn(200), mencion: pn(550) }), /Solo la dueña principal/);
  assert.match(await run('tester add @550', { mencion: pn(550) }), /ahora es tester permanente/);
  assert.equal(U.esPrincipalReal('9550@lid'), true);
  assert.equal(U.esPrincipalVerdadera(pn(550)), false);
  assert.equal(U.isBotOwner(pn(550)), true);
  assert.equal(U.esDuenaPrincipal(pn(550)), true);
  assert.match(await run('tester add @551', { quien: pn(550), mencion: pn(551) }), /Solo la dueña principal/);
  assert.match(await run('owner del @100', { quien: pn(550), mencion: pn(100) }), /es la dueña principal/);
  assert.match(await run('vip add @551', { quien: pn(550), mencion: pn(551) }), /ahora es VIP/);
  assert.match(await run('vip add @550', { quien: pn(200), mencion: pn(550) }), /es tester/);
  assert.equal(U.esPrincipalReal(pn(200)), false);

  // Al quitarle el rol pierde todo, aunque estuviera simulando ser owner
  U.simularRol('owner', pn(550));
  assert.equal(U.esPrincipalReal(pn(550)), false);
  await run('tester del @550', { mencion: pn(550) });
  assert.equal(U.esDuenaPrincipal(pn(550)), false);
  assert.equal(U.isBotOwner(pn(550), '9550@lid'), false);

  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await run('tester add @552 1h', { mencion: pn(552) });
  assert.equal(U.esPrincipalReal(pn(552)), true);
  t.mock.timers.tick(60 * 60 * 1000);
  assert.equal(U.esPrincipalReal(pn(552)), false);
  assert.equal(U.isBotOwner(pn(552)), false);
});
