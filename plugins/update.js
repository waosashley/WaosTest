const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const U = require('../lib/utils');

const execFileAsync = promisify(execFile);
const DIR_BOT = '/root/mi-bot-admin';
const PROCESO_PM2 = 'ashp-bot';
let ocupado = false;

// Solo la dueña principal. Descarga los cambios y reinicia el bot con pm2.
module.exports = {
  name: 'update',
  run: async ({ senderJid, senderPn, reply }) => {
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    if (ocupado) return reply({ text: '⏳ Ya hay una actualización en curso.' });
    ocupado = true;
    await reply({ text: '⏳ Actualizando el bot…' });
    try {
      const { stdout, stderr } = await execFileAsync('sh', ['-c', 'git pull origin main && npm install --omit=dev'], {
        cwd: DIR_BOT, timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024,
      });
      const resumen = (stdout + stderr).trim().split('\n').slice(-6).join('\n').slice(0, 800);
      await reply({ text: `✅ Código actualizado. Reiniciando…\n\`\`\`${resumen}\`\`\`` });
      // Desacoplado: pm2 mata este proceso al reiniciarlo, así que el reinicio sigue por su cuenta
      spawn('pm2', ['restart', PROCESO_PM2], { detached: true, stdio: 'ignore' }).unref();
    } catch (e) {
      const detalle = String(e.stderr || e.message || e).trim().split('\n').slice(-6).join('\n').slice(0, 800);
      await reply({ text: `❌ No pude actualizar, el bot no se reinició.\n\`\`\`${detalle}\`\`\`` });
    } finally {
      ocupado = false;
    }
  },
};
