const { execFile } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { access, stat } = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');

const ejecutar = promisify(execFile);
const LIMITE_MB = 200;
const LIMITE_BYTES = LIMITE_MB * 1024 * 1024;
const APKEDITOR = 'APKEditor-1.4.9.jar';
const OPCIONES = { timeout: 120_000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 };

class ErrorXapk extends Error {}

async function convertirXapk(entrada, dir, dataDir) {
  const partes = path.join(dir, 'partes');
  let cantidad;
  try {
    const { stdout } = await ejecutar('python3', ['-I', path.join(__dirname, 'xapk.py'), entrada, partes], OPCIONES);
    cantidad = Number(stdout.trim());
  } catch (e) {
    if (e.code === 2) throw new ErrorXapk('Este XAPK contiene archivos OBB. Instálalo como XAPK: esos datos no caben en un APK independiente.');
    if (e.code === 3) throw new ErrorXapk('El XAPK no es válido o sus APK internos superan el límite de conversión.');
    throw e;
  }

  const fusionado = cantidad > 1;
  let apk = path.join(partes, '0.apk');
  if (fusionado) {
    const jar = path.resolve(process.env.APKEDITOR_JAR || path.join(dataDir, 'tools', APKEDITOR));
    await access(jar);
    const sinFirma = path.join(dir, 'fusionado.apk');
    await ejecutar('java', ['-Xmx512m', '-jar', jar, 'm', '-i', partes, '-o', sinFirma,
      '-clean-meta', '-validate-modules', '-extractNativeLibs', 'true'], OPCIONES);
    if ((await stat(sinFirma)).size > LIMITE_BYTES) throw new ErrorXapk(`El APK resultante supera ${LIMITE_MB} MB.`);

    // Una clave por conversión evita que dos APK de distintos usuarios compartan firma.
    const clave = path.join(dir, 'firma.p12');
    const env = { ...process.env, XAPK_SIGN_PASS: randomBytes(24).toString('hex') };
    await ejecutar('keytool', ['-genkeypair', '-noprompt', '-storetype', 'PKCS12', '-keystore', clave,
      '-storepass:env', 'XAPK_SIGN_PASS', '-alias', 'xapk', '-keyalg', 'RSA', '-keysize', '2048',
      '-validity', '3650', '-dname', 'CN=ASHP XAPK'], { ...OPCIONES, env });

    apk = path.join(dir, 'resultado.apk');
    await ejecutar('apksigner', ['-JXmx512m', 'sign', '--ks', clave, '--ks-pass', 'env:XAPK_SIGN_PASS', '--ks-key-alias', 'xapk',
      '--v4-signing-enabled', 'false', '--out', apk, sinFirma], { ...OPCIONES, env });
  }

  if ((await stat(apk)).size > LIMITE_BYTES) throw new ErrorXapk(`El APK resultante supera ${LIMITE_MB} MB.`);
  await ejecutar('apksigner', ['-JXmx512m', 'verify', apk], OPCIONES);
  return { apk, fusionado };
}

module.exports = { convertirXapk, ErrorXapk, LIMITE_MB, LIMITE_BYTES };
