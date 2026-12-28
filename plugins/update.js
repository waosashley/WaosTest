const { execFile, spawn } = require('child_process');
const path = require('path');
const { promisify } = require('util');
const U = require('../lib/utils');

const execFileAsync = promisify(execFile);
const DIR_BOT = '/root/mi-bot-admin';
const PROCESO_PM2 = 'ashp-bot';
const OPCIONES_LENTAS = { cwd: DIR_BOT, timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 };
const opciones = OPCIONES_LENTAS;

// Update instantáneo: en vez de los ~45 s de npm test, se hace un chequeo de sintaxis
// de los archivos modificados (~1-2 s) y el arranque sigue de inmediato. La batería
// completa de tests corre DESPUÉS en segundo plano y deja el resumen en el log de pm2:
// si hubiera regresión, se retrocede con git revert desde cualquier máquina.
async function chequeoSintaxis(anterior, cabeza, cwd = DIR_BOT) {
  const { stdout } = await execFileAsync('git', ['diff', '--name-only', '--diff-filter=d', anterior.trim(), cabeza, '--', 'plugins/', 'lib/', 'index.js'], { ...OPCIONES_LENTAS, cwd }); // d: sin los borrados
  const archivos = stdout.split('\n').map(a => a.trim()).filter(a => a.endsWith('.js') && !a.startsWith('.claude'));
  await Promise.all(archivos.map(a => new Promise((ok, mala) => {
    execFile('node', ['--check', a], { cwd }, (err, _o, stderr) => err ? mala(new Error(`${a}: ${String(stderr).trim().split('\n')[0]}`)) : ok());
  })));
  return archivos.length;
}

// Suite completa en segundo plano: no frena el reinicio. La salida entera queda en tests-update.log
// y el resumen, en el log de errores de pm2. A los 5 minutos se corta, con todos sus procesos.
const GUION_TESTS = `(
  timeout -k 10 "$1" npm test > "$2" 2>&1
  c=$?
  case $c in
    0) r="✅ pasaron todos" ;;
    124|137) r="⏱️ cortados: superaron el límite de $1 s" ;;
    *) r="❌ fallaron (código $c)" ;;
  esac
  { echo "[UPDATE] tests: $r. Detalle: $2"; grep -E "^ *(not ok|✖) " "$2" | head -20; } >> "$3"
) &`;

function testEnSegundoPlano({ cwd = DIR_BOT, limite = 300, log = process.env.pm_err_log_path || '/dev/null' } = {}) {
  const env = { ...process.env };
  delete env.TMPDIR; // es la carpeta temporal del bot, que se vacía al reiniciar: dejaría a los tests sin sus archivos
  // El sh termina enseguida y los tests quedan huérfanos: así pm2 no los mata al reiniciar el bot
  spawn('sh', ['-c', GUION_TESTS, 'sh', String(limite), path.join(cwd, 'tests-update.log'), log], { cwd, env, detached: true, stdio: 'ignore' })
    .on('error', e => console.error('[UPDATE] tests:', e.message))
    .unref();
}

let ocupado = false;

// Solo la dueña principal. Descarga los cambios y reinicia el bot con pm2.
module.exports = {
  name: 'update',
  privado: true,
  chequeoSintaxis,
  testEnSegundoPlano,
  run: async ({ senderJid, senderPn, sock, msg, groupJid, reply }) => {
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    if (ocupado) return;
    ocupado = true;
    const pasos = await reply({ text: '⚡ *Update* · git pull…' }).catch(() => null);
    const aviso = (t) => pasos && sock.sendMessage(groupJid, { text: t, edit: pasos.key }).catch(() => {});
    try {
      const { stdout: anterior } = await execFileAsync('git', ['rev-parse', 'HEAD'], opciones);
      await execFileAsync('git', ['pull', '--ff-only', 'origin', 'main'], opciones);
      const cabeza = (await execFileAsync('git', ['rev-parse', 'HEAD'], opciones)).stdout.trim();
      const { stdout: dependencias } = await execFileAsync('git', [
        'diff', '--name-only', anterior.trim(), cabeza, '--', 'package.json', 'package-lock.json',
      ], opciones);
      if (dependencias.trim()) {
        await aviso('⚡ *Update* · dependencias cambiadas, npm ci (~10 s)…');
        await execFileAsync('npm', ['ci', '--omit=dev'], opciones);
      }
      await aviso('⚡ *Update* · chequeo de sintaxis…');
      await chequeoSintaxis(anterior, cabeza);
      await sock.sendMessage(groupJid, { react: { text: '✅', key: msg.key } }).catch(() => {});
      testEnSegundoPlano();
      await require('../lib/lienzo').avisarReinicio();
      // Desacoplado: pm2 mata este proceso al reiniciarlo, así que el reinicio sigue por su cuenta
      spawn('pm2', ['restart', PROCESO_PM2, '--update-env'], { detached: true, stdio: 'ignore' }).unref();
    } catch (e) {
      // Decir el paso exacto donde murió y el detalle de npm/git para poder depurarlo desde el chat
      const origen = e.cmd || e.message || '';
      const detalle = String(e.stderr || e.stdout || e.message || e).trim().split('\n').filter(Boolean).slice(-4).join('\n').slice(0, 700);
      console.error('[UPDATE]', detalle);
      const fracaso = ['❌ *Update fallido*', '▸ Paso: `' + origen.split(' ')[0] + '`', detalle].filter(Boolean).join('\n');
      await aviso(fracaso).catch(() => {});
      if (!pasos) await reply({ text: '❌ No se pudo actualizar el bot.' });
    } finally {
      ocupado = false;
    }
  },
};
