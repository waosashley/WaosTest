require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const plugin = require('../plugins/promotec');

const BOT = { id: '99@lid', admin: 'admin' };
const grupo = (id, participants, extra = {}) => ({ id, subject: id.split('@')[0].toUpperCase(), linkedParent: 'com@g.us', participants, ...extra });

async function usar({ metas, sender = '1@lid', isOwner = false, isAdmin = true, target = '5@lid', estado = () => '200' }) {
  const cambios = [], dicho = [];
  const sock = {
    user: { id: '990:3@s.whatsapp.net', lid: '99:3@lid' },
    groupMetadata: async id => metas.find(g => g.id === id),
    groupFetchAllParticipating: async () => Object.fromEntries(metas.map(g => [g.id, g])),
    groupParticipantsUpdate: async (id, quien, accion) => { cambios.push([id, quien[0], accion]); return [{ status: estado(id), jid: quien[0] }]; },
  };
  await plugin.run({ sock, msg: { message: {} }, groupJid: metas[0].id, senderJid: sender, isAdmin, isOwner, getTarget: () => target, reply: async c => dicho.push(c.text), pausa: 0 });
  return { cambios, texto: dicho.join('\n') };
}

const comunidad = p => [
  grupo(`${p}a@g.us`, [BOT, { id: '1@lid', admin: 'admin' }, { id: '5@lid', phoneNumber: '500@s.whatsapp.net', admin: null }]),
  grupo(`${p}b@g.us`, [BOT, { id: '500@s.whatsapp.net', admin: null }]),
  grupo(`${p}c@g.us`, [BOT, { id: '5@lid', admin: 'admin' }]),
  grupo(`${p}d@g.us`, [BOT]),
  grupo(`${p}e@g.us`, [{ id: '99@lid', admin: null }, { id: '5@lid', admin: null }]),
  grupo(`${p}avisos@g.us`, [BOT, { id: '1@lid', admin: 'admin' }, { id: '5@lid', admin: null }], { isCommunityAnnounce: true }),
  { ...grupo(`${p}otro@g.us`, [BOT, { id: '5@lid', admin: null }]), linkedParent: 'otra@g.us' },
];

test('!promotec da admin en los grupos de la comunidad, por LID o por número, y cuenta los que no', async () => {
  const { cambios, texto } = await usar({ metas: comunidad('p') });
  assert.deepEqual(cambios, [['pa@g.us', '5@lid', 'promote'], ['pb@g.us', '500@s.whatsapp.net', 'promote']], 'ni avisos ni otra comunidad');
  assert.match(texto, /admin en 2 grupos/);
  assert.match(texto, /Ya era admin en: PC\nNo está en: PD\nNo soy admin en: PE$/);
});

test('!promotec: el admin de un solo grupo no puede; el staff del bot sí', async () => {
  const metas = comunidad('q');
  metas[5].participants[1].admin = null;
  const no = await usar({ metas });
  assert.equal(no.cambios.length, 0);
  assert.match(no.texto, /Solo los admins de la comunidad/);
  assert.equal((await usar({ metas, isOwner: true })).cambios.length, 2);
  assert.deepEqual(await usar({ metas, isAdmin: false }), { cambios: [], texto: '' });
});

test('!promotec no dice que funcionó si WhatsApp lo rechaza, y avisa fuera de una comunidad', async () => {
  const r = await usar({ metas: comunidad('r'), estado: id => (id.startsWith('ra') ? '403' : '200') });
  assert.match(r.texto, /admin en 1 grupo de/);
  assert.match(r.texto, /WhatsApp no lo permitió en: RA/);
  const suelto = await usar({ metas: [{ ...grupo('suelto@g.us', [BOT]), linkedParent: undefined }] });
  assert.match(suelto.texto, /no pertenece a una comunidad/);
  assert.equal(suelto.cambios.length, 0);
});
