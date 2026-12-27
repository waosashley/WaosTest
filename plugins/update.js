const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const U = require('../lib/utils');

const execFileAsync = promisify(execFile);
const DIR_BOT = '/root/mi-bot-admin';
const PROCESO_PM2 = 'ashp-bot';
const opciones = { cwd: DIR_BOT, timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 };
let ocupado = false;

// Solo la dueña principal. Descarga los cambios y reinicia el bot con pm2.
module.exports = {
  name: 'update',
  privado: true,
  run: async ({ senderJid, senderPn, sock, msg, groupJid, reply }) => {
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    if (ocupado) return;
    ocupado = true;
    try {
      const { stdout: anterior } = await execFileAsync('git', ['rev-parse', 'HEAD'], opciones);
      await execFileAsync('git', ['pull', '--ff-only', 'origin', 'main'], opciones);
      const { stdout: dependencias } = await execFileAsync('git', [
        'diff', '--name-only', anterior.trim(), 'HEAD', '--', 'package.json', 'package-lock.json',
      ], opciones);
      if (dependencias.trim()) await execFileAsync('npm', ['ci', '--omit=dev'], opciones);
      await execFileAsync('npm', ['test'], opciones);
      await sock.sendMessage(groupJid, { react: { text: '✅', key: msg.key } }).catch(() => {});
      await require('../lib/lienzo').avisarReinicio();
      // Desacoplado: pm2 mata este proceso al reiniciarlo, así que el reinicio sigue por su cuenta
      spawn('pm2', ['restart', PROCESO_PM2, '--update-env'], { detached: true, stdio: 'ignore' }).unref();
    } catch (e) {
      console.error('[UPDATE]', String(e.stderr || e.message || e).trim());
      await reply({ text: '❌ No se pudo actualizar el bot.' });
    } finally {
      ocupado = false;
    }
  },
};
