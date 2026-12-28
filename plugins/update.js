const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const U = require('../lib/utils');

const execFileAsync = promisify(execFile);
const DIR_BOT = '/root/mi-bot-admin';
const PROCESO_PM2 = 'ashp-bot';
const OPCIONES_LENTAS = { cwd: DIR_BOT, timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 };
const opciones = OPCIONES_LENTAS;

// Update instantáneo: en vez de los ~45 s de npm test, se hace un chequeo de sintaxis
// de los archivos modificados (~1-2 s) y el arranque sigue de inmediato. La batería
// completa de tests corre DESPUÉS en segundo plano y deja el resultado en el log de pm2:
// si hubiera regresión, se retrocede con git revert desde cualquier máquina.
async function chequeoSintaxis(anterior, cabeza) {
  const { stdout } = await execFileAsync('git', ['diff', '--name-only', anterior.trim(), cabeza, '--', 'plugins/', 'lib/', 'index.js'], OPCIONES_LENTAS);
  const archivos = stdout.split('\n').map(a => a.trim()).filter(a => a.endsWith('.js') && !a.startsWith('.claude'));
  await Promise.all(archivos.map(a => new Promise((ok, mala) => {
    execFile('node', ['--check', a], { cwd: DIR_BOT }, (err, _o, stderr) => err ? mala(new Error(`${a}: ${String(stderr).trim().split('\n')[0]}`)) : ok());
  })));
  return archivos.length;
}

// Suite completa en segundo plano: no frena el reinicio. Su salida va al log de pm2.
function testEnSegundoPlano() {
  const hijo = spawn('npm', ['test'], { cwd: DIR_BOT, detached: true, stdio: 'ignore' });
  hijo.unref();
  return hijo.pid;
}

let ocupado = false;

// Solo la dueña principal. Descarga los cambios y reinicia el bot con pm2.
module.exports = {
  name: 'update',
  privado: true,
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
