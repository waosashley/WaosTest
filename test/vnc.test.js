const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

const asentar = () => new Promise(r => setImmediate(r));

function cargar(archivo, deps, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve(archivo), 'utf8'), {
    module, console: { error() {} }, process, encodeURIComponent, setTimeout, clearTimeout,
    require: id => deps[id] ?? require(id), ...globals,
  });
  return module.exports;
}

// lib/vnc.js sin abrir procesos ni túneles reales
function cargarVnc(t, abrirTunel) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-vnc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const procesos = [];
  const estado = { tunelesCerrados: 0 };
  const tunel = () => ({ url: 'https://x.trycloudflare.com/vnc.html', proceso: new EventEmitter(), cerrar: () => { estado.tunelesCerrados++; } });
  const vnc = cargar('../lib/vnc', {
    'node:child_process': {
      execFileSync() {},
      spawn: (_timeout, args, opciones) => {
        const p = Object.assign(new EventEmitter(), { args, env: opciones.env, muerto: false, kill() { p.muerto = true; }, stdio: [null, null, null, new EventEmitter()] });
        procesos.push(p);
        if (args.includes('Xvnc')) setImmediate(() => p.stdio[3].emit('data', '7\n'));
        return p;
      },
    },
    './utils': { TMP_DIR: dir },
    './tunel': { abrirTunel: abrirTunel ? () => abrirTunel(tunel) : async () => tunel() },
  });
  return { vnc, procesos, estado, dir };
}

test('vnc: enlace con clave nueva, sin puerto VNC, sin claves del bot, y stop lo cierra todo', async t => {
  process.env.DEEPSEEK_API_KEY = 'secreta';
  t.after(() => delete process.env.DEEPSEEK_API_KEY);
  const { vnc, procesos, estado, dir } = cargarVnc(t);
  const [a, b] = await Promise.all([vnc.iniciar(), vnc.iniciar()]);
  assert.equal(a.url, b.url);
  assert.equal(procesos.length, 3);
  assert.match(a.url, /vnc\.html#.*token%3D[0-9a-f]{48}$/);
  const [xvnc, escritorio, web] = procesos;
  assert.equal(xvnc.args[xvnc.args.indexOf('-rfbport') + 1], '-1');
  assert.match(web.args.at(-1), /^127\.0\.0\.1:\d+$/);
  assert.equal(escritorio.env.DISPLAY, ':7');
  assert.ok(procesos.every(p => !('DEEPSEEK_API_KEY' in p.env)));

  assert.equal(vnc.detener(), true);
  assert.ok(procesos.every(p => p.muerto));
  assert.equal(estado.tunelesCerrados, 1);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(vnc.detener(), false);

  const nueva = await vnc.iniciar();
  assert.notEqual(nueva.url, a.url);
  procesos.at(-1).emit('exit', 1); // si cae una pieza, se cierra todo
  assert.equal(vnc.activa(), false);
  assert.ok(procesos.every(p => p.muerto));
});

test('vnc: se cierra solo a la hora', async t => {
  const temporizadores = [];
  t.mock.method(global, 'setTimeout', (fn, ms) => { temporizadores.push({ fn, ms }); return 0; });
  const propio = cargarVnc(t);
  t.mock.restoreAll();
  await propio.vnc.iniciar();
  const cierre = temporizadores.find(x => x.ms === 60 * 60 * 1000);
  cierre.fn();
  assert.equal(propio.vnc.activa(), false);
  assert.ok(propio.procesos.every(p => p.muerto));
});

test('vnc: stop mientras se abre no deja nada en marcha', async t => {
  const espera = Promise.withResolvers();
  const { vnc, procesos, estado } = cargarVnc(t, async tunel => { await espera.promise; return tunel(); });
  const abriendo = vnc.iniciar();
  abriendo.catch(() => {});
  while (procesos.length < 3) await asentar();
  assert.equal(vnc.detener(), true);
  espera.resolve();
  await assert.rejects(abriendo, /se cerró antes/);
  assert.equal(estado.tunelesCerrados, 1);
  assert.equal(vnc.activa(), false);
});

test('!vnc solo obedece a la dueña principal y manda el enlace por privado', async () => {
  const llamadas = [];
  const Vnc = {
    iniciar: async () => { llamadas.push('iniciar'); return { url: 'https://enlace', restanteMs: 3600000 }; },
    detener: () => { llamadas.push('detener'); return true; }, activa: () => false,
  };
  const plugin = cargar('../plugins/vnc', {
    '../lib/utils': {
      esPrincipalVerdadera: j => ['duena', 'simulando'].includes(j),
      esPrincipalReal: j => ['duena', 'tester'].includes(j), aPrefijo: x => x,
    },
    '../lib/vnc': Vnc, '../lib/mutes': { formatoRestante: () => '1h' },
  });
  const run = async (senderJid, accion, extra = {}) => {
    const textos = [], enviados = [];
    await plugin.run({
      sock: { sendMessage: async (jid, m) => { enviados.push({ jid, ...m }); } },
      groupJid: 'g@g.us', senderJid, senderPn: 'privado@s.whatsapp.net', args: [accion], reply: async m => { textos.push(m.text); }, ...extra,
    });
    return { textos: textos.join('\n'), enviados };
  };
  for (const otro of ['tester', 'owner', 'simulando']) assert.match((await run(otro, 'start')).textos, /Solo la dueña principal/);
  await run('duena', 'start', { subbot: true });
  assert.deepEqual(llamadas, []);

  const { textos, enviados } = await run('duena', 'start');
  assert.doesNotMatch(textos, /https/);
  assert.equal(enviados[0].jid, 'privado@s.whatsapp.net');
  assert.match(enviados[0].text, /https:\/\/enlace/);

  const fallo = await run('duena', 'start', { sock: { sendMessage: async () => { throw new Error('sin red'); } } });
  assert.match(fallo.textos, /cerré el VNC/);
  assert.equal(llamadas.at(-1), 'detener');
  assert.match((await run('duena', 'stop')).textos, /VNC cerrado/);
});
