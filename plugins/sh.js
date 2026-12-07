const { execFile } = require('child_process');
const U = require('../lib/utils');

const TIMEOUT_MS = 15 * 60 * 1000;
const MAX_SALIDA = 3500;

// Solo la dueña principal, solo por chat privado: la salida de un comando no debe llegar a un grupo.
module.exports = {
  name: 'sh',
  privado: true,
  run: async ({ sock, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    if (groupJid.endsWith('@g.us')) return reply({ text: '🔒 !sh solo funciona por chat privado.' });

    const cmd = commandText.replace(/^[!.]\S+\s*/, '').trim();
    if (!cmd) return reply({ text: 'Uso: !sh <comando>  (ej. !sh cd /root/mi-bot-admin && git pull origin main)' });

    await reply({ text: `⏳ Ejecutando:\n\`\`\`${cmd}\`\`\`` });
    execFile('/bin/bash', ['-c', cmd], { timeout: TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }, async (err, stdout, stderr) => {
      const codigo = err ? (err.code ?? (err.killed ? 'timeout' : 'error')) : 0;
      let salida = `${stdout}${stderr ? `\n[stderr]\n${stderr}` : ''}`.trim() || '(sin salida)';
      if (salida.length > MAX_SALIDA) salida = `…${salida.slice(-MAX_SALIDA)}`;
      await sock.sendMessage(groupJid, { text: `✅ Terminó (código ${codigo}):\n\`\`\`\n${salida}\n\`\`\`` })
        .catch(e => console.error('[SH] envío', e.message));
    });
  },
};
