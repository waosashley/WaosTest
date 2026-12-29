require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { proto } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');

const url = 'https://llamadas.ejemplo.com/#clave=abc', datos = { url, boton: 'Abrir', texto: `*Título*\n${url}\n\nCaduca en 10 minutos.` };
const revisar = (m, pie) => {
  const { header, body, footer, nativeFlowMessage } = m.interactiveMessage;
  assert.deepEqual([header.title, body.text, footer?.text], ['Título', 'Caduca en 10 minutos.', pie]);
  assert.deepEqual(nativeFlowMessage.buttons.map(b => [b.name, JSON.parse(b.buttonParamsJson)]), [['cta_url', { display_text: 'Abrir', url }]]);
};

test('en un grupo, el botón va cifrado solo para quien los pidió', async () => {
  const nodos = [], cifrado = [];
  const sock = {
    user: { id: '9@s.whatsapp.net', lid: '9@lid' }, groupMetadata: async () => ({ addressingMode: 'lid' }),
    getUSyncDevices: async () => [{ jid: '1:2@lid' }], assertSessions: async () => {},
    signalRepository: { encryptMessage: async ({ data }) => { cifrado.push(data); return { type: 'msg', ciphertext: Buffer.from('x') }; } },
    sendNode: async n => { nodos.push(n); }, relayMessage: () => assert.fail('nunca a todo el grupo'), sendMessage: () => assert.fail('nunca a todo el grupo'),
  };
  await enviarEnlace(sock, 'g@g.us', { ...datos, texto: `${datos.texto}\n\n🤫 Este mensaje solo lo puedes ver tú`, solo: '1@lid' });
  assert.deepEqual(nodos.map(n => n.attrs.participant), ['1@lid', '1:2@lid']);
  assert.deepEqual(nodos[0].content.map(n => n.tag), ['enc', 'biz'], 'sin el nodo biz WhatsApp no muestra el botón');
  revisar(proto.Message.decode(cifrado[0].subarray(0, cifrado[0].length - cifrado[0].at(-1))), '🤫 Este mensaje solo lo puedes ver tú');
  await assert.rejects(enviarEnlace(sock, 'g@g.us', { ...datos, solo: false }), /todo el grupo/);
});

test('por privado lleva botón y, si WhatsApp no lo acepta, el enlace escrito', async t => {
  const enviados = [];
  let falla = false;
  const sock = { relayMessage: async (j, m, o) => { if (falla) throw new Error('no'); assert.equal(o.additionalNodes[0].tag, 'biz'); enviados.push([j, m]); }, sendMessage: async (j, m) => { enviados.push([j, m]); } };
  await enviarEnlace(sock, '1@s.whatsapp.net', datos);
  revisar(enviados[0][1]);
  falla = true;
  t.mock.method(console, 'error', () => {});
  await enviarEnlace(sock, '1@s.whatsapp.net', datos);
  assert.deepEqual(enviados[1], ['1@s.whatsapp.net', { text: datos.texto, linkPreview: null }]);
  const grupo = [];
  t.mock.method(U, 'relayPrivadoEnGrupo', async (s, g, j, c) => { if (c.interactiveMessage) throw new Error('no'); grupo.push([g, j, c.extendedTextMessage.text]); });
  await enviarEnlace(sock, 'g@g.us', { ...datos, solo: '1@lid' });
  assert.deepEqual(grupo, [['g@g.us', '1@lid', datos.texto]]);
});

test('todo comando que manda el enlace de una página usa el botón', () => {
  const dir = path.join(__dirname, '..', 'plugins');
  const con = fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]).filter(([, s]) => /caduca en 10 minutos/.test(s) && /\.enlace\(/.test(s));
  assert.ok(con.length >= 8);
  for (const [f, s] of con) assert.match(s, /enviarEnlace\(/, f);
});
