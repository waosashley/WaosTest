const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const AdmZip = require('adm-zip');
const { convertirXapk } = require('../lib/xapk');

const python = spawnSync('python3', ['--version']).status === 0;

function temporal(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashp-xapk-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function zip(archivo, entradas) {
  const paquete = new AdmZip();
  for (const [nombre, datos] of Object.entries(entradas)) paquete.addFile(nombre, Buffer.from(datos));
  paquete.writeZip(archivo);
}

test('rechaza XAPK con OBB o APK internos inválidos antes de convertir', { skip: !python }, async t => {
  const dir = temporal(t);
  const entrada = path.join(dir, 'entrada.xapk');
  zip(entrada, { 'Android/obb/demo/main.obb': 'datos', 'base.apk': 'no importa' });
  for (const modo of ['1', '2']) {
    await assert.rejects(convertirXapk(entrada, dir, dir, modo), /contiene archivos OBB/);
  }
  zip(entrada, { 'base.apk': 'no es un APK' });
  await assert.rejects(convertirXapk(entrada, dir, dir, '1'), /no es válido/);
});

test('fusiona un APK base y un split, y conserva la firma si recibe un solo APK', {
  skip: !python || !process.env.XAPK_TEST_FRAMEWORK,
}, async t => {
  const dir = temporal(t);
  const ejecutar = (bin, ...args) => execFileSync(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  const recursos = path.join(dir, 'res');
  for (const [carpeta, nombre] of [['values', 'test'], ['values-es', 'prueba']]) {
    const destino = path.join(recursos, carpeta);
    fs.mkdirSync(destino, { recursive: true });
    fs.writeFileSync(path.join(destino, 'strings.xml'), `<resources><string name="app">${nombre}</string></resources>`);
  }
  const manifiesto = path.join(dir, 'AndroidManifest.xml');
  fs.writeFileSync(manifiesto, `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="org.example.xapktest" android:versionCode="1">
    <uses-sdk android:minSdkVersion="21" />
    <application android:label="@string/app"><activity android:name=".Main">
      <intent-filter><action android:name="android.intent.action.MAIN" />
      <category android:name="android.intent.category.LAUNCHER" /></intent-filter>
    </activity></application></manifest>`);
  const base = path.join(dir, 'base.apk');
  ejecutar('aapt', 'package', '-I', process.env.XAPK_TEST_FRAMEWORK, '-M', manifiesto, '-S', recursos,
    '-F', base, '--split', 'es');
  const splits = fs.readdirSync(dir).filter(nombre => nombre !== 'base.apk' && nombre.startsWith('base'));
  assert.equal(splits.length, 1);
  const split = path.join(dir, splits[0]);

  const entrada = path.join(dir, 'partes.xapk');
  zip(entrada, { 'split_config.apk': fs.readFileSync(split), 'base.apk': fs.readFileSync(base) });
  await assert.rejects(convertirXapk(entrada, dir, dir, '1'), /varios APK.*!xapktoapk 2/);
  const { apk, fusionado } = await convertirXapk(entrada, dir, dir, '2');
  assert.equal(fusionado, true);
  assert.match(ejecutar('aapt', 'dump', 'badging', apk), /package: name='org\.example\.xapktest'/);
  ejecutar('apksigner', 'verify', apk);
  assert.doesNotMatch(ejecutar('aapt', 'dump', 'configurations', base), /^es(?:-|$)/m);
  assert.match(ejecutar('aapt', 'dump', 'configurations', apk), /^es(?:-|$)/m);

  const individual = path.join(dir, 'individual');
  fs.mkdirSync(individual);
  const uno = path.join(individual, 'entrada.xapk');
  ejecutar('python3', '-c', `import sys, zipfile
with open(sys.argv[1], 'wb') as archivo:
    archivo.truncate(201 * 1024 * 1024)
with zipfile.ZipFile(sys.argv[1], 'a') as archivo:
    archivo.write(sys.argv[2], 'base.apk')`, uno, apk);
  let descargas = 0;
  const module = { exports: {} };
  const archivoPlugin = require.resolve('../plugins/xapktoapk');
  vm.runInNewContext(fs.readFileSync(archivoPlugin, 'utf8'), {
    module, AbortController, setTimeout, clearTimeout,
    require(id) {
      if (id === '../lib/utils') return { DATA_DIR: dir, TMP_DIR: individual };
      if (id === '@whiskeysockets/baileys') return {
        ...require(id),
        downloadContentFromMessage: () => {
          descargas++;
          return fs.createReadStream(uno);
        },
      };
      return require(id);
    },
  });
  const documento = { fileName: 'prueba.XAPK', fileLength: fs.statSync(uno).size };
  const mensaje = { documentWithCaptionMessage: { message: { documentMessage: documento } } };
  const msg = { message: { extendedTextMessage: { contextInfo: { quotedMessage: mensaje } } } };
  await module.exports.run({ args: ['help'], reply: async ({ text }) => {
    assert.match(text, /!xapktoapk 1.*\n.*!xapktoapk 2.*\n.*!xapktoapk help/);
  } });
  assert.equal(descargas, 0);
  documento.fileName = 'prueba.apk';
  await module.exports.run({ msg, args: ['2'], reply: async ({ text }) => {
    assert.match(text, /ya es un APK/);
  } });
  assert.equal(descargas, 0);
  documento.fileName = 'prueba.XAPK';
  const respuestas = [];
  await module.exports.run({ msg, args: ['1'], reply: async contenido => {
    respuestas.push(contenido);
    if (contenido.document) assert.deepEqual(fs.readFileSync(contenido.document.url), fs.readFileSync(apk));
  } });
  assert.equal(descargas, 1);
  assert.equal(respuestas.length, 1);
  assert.equal(respuestas[0].fileName, 'prueba.apk');
  assert.equal(respuestas[0].caption, undefined);
  assert.deepEqual(fs.readdirSync(individual), ['entrada.xapk']);
});
