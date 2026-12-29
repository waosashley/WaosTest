require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../lib/utils');
U.saveJSON('miembrosfb.json', { cookies: 'c_user=1; xs=2', grupoDefecto: '123456' });
U.activarDuenaPrincipal('5215500001111@s.whatsapp.net');
const FB = require('../plugins/miembrosfb');

test('!miembrosfb avisa una vez al acercarse y otra al llegar a cada millar', async t => {
  let miembros = 20850, ahora = Date.now(), login = false, falla = false;
  t.mock.method(Date, 'now', () => ahora);
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => new Response(login
    ? `<title>Log into Facebook</title>${' '.repeat(80)}` : `<title>Mi grupo | Facebook</title>{"facepile_profiles":{"count":${miembros}}}${' '.repeat(80)}`));
  const enviados = [];
  const sock = { user: { id: '1' }, sendMessage: async (chat, m) => { if (falla) throw new Error('corte'); enviados.push([chat, m.text]); return { key: {} }; } };
  const usar = async (chat, texto, isOwner = true) => { const r = []; await FB.run({ sock, msg: {}, groupJid: chat, senderJids: [], isOwner, abierto: true, args: texto.split(' ').filter(Boolean), reply: async m => { r.push(m.text); return { key: {} }; } }); return r.join('\n'); };
  const mirar = async n => { miembros = n; ahora += 30 * 60e3; enviados.length = 0; await FB.vigilar(sock); return enviados.map(e => e[1]); };

  assert.deepEqual(await mirar(20950), [], 'apagado por defecto');
  assert.equal(await usar('a@g.us', 'avisos on', false), '', 'solo el staff los activa');
  miembros = 20850; ahora += 30 * 60e3;
  assert.match(await usar('a@g.us', 'avisos on'), /20\.850.*21\.000/s);
  assert.deepEqual(await mirar(20899), []);
  assert.deepEqual(await mirar(20900), ['📈 Nos estamos acercando a los *21.000*']);
  assert.deepEqual(await mirar(20880), []);
  assert.deepEqual(await mirar(20990), [], 'no se repite');
  falla = true;
  assert.deepEqual(await mirar(21003), []);
  falla = false;
  assert.deepEqual(await mirar(21003), ['🎉 Felicitaciones, llegamos a los *21.000* en la comunidad'], 'si no se pudo enviar, se reintenta');
  assert.deepEqual([await mirar(20998), await mirar(21001)], [[], []], 'aunque baje y vuelva a subir');
  assert.deepEqual(await mirar(21950), ['📈 Nos estamos acercando a los *22.000*']);

  await usar('a@g.us', 'avisos off');
  await usar('a@g.us', 'avisos on');
  FB.panel.avisar('a@g.us', false);
  FB.panel.avisar('a@g.us', true);
  await usar('a@g.us', 'avisos on');
  assert.deepEqual(await mirar(21960), [], 'apagar y encender no repite el aviso');
  await usar('a@g.us', 'avisos off');
  assert.deepEqual(await mirar(22010), []);
  FB.panel.avisar('a@g.us', true);
  assert.deepEqual(await mirar(22020), [], 'ni felicita tarde');
  assert.deepEqual(await mirar(22930), ['📈 Nos estamos acercando a los *23.000*'], 'pasado el millar, vuelve a avisar');

  login = true;
  assert.match((await mirar(1))[0], /cookies de Facebook/);
  assert.deepEqual(await mirar(1), [], 'lo de las cookies se dice una vez');
  login = false;
  await usar('a@g.us', 'avisos off');
  assert.deepEqual(await mirar(22000), []);
  assert.deepEqual(U.loadJSON('miembrosfb.json', {}).avisos, {});
});
