const U = require('../lib/utils');
const path = require('path');
const fs = require('fs');
module.exports = {
  name: 'listcmd',
  run: async ({ groupJid, sock, reply }) => {
    // Cada comando se guarda bajo fileSha y contentHash; tras recargar el JSON son objetos distintos, se deduplica por fileSha
    const seen = new Set();
    const unique = [];
    for (const e of Object.values(U.stickerCommands)) {
      const clave = e.fileSha || e.cmd;
      if (seen.has(clave)) continue;
      seen.add(clave); unique.push(e);
    }
    if (!unique.length) return reply({ text: 'No hay comandos de sticker registrados.' });
    await sock.sendMessage(groupJid, { text: `Comandos de sticker: ${unique.length}` });
    for (const e of unique) {
      const fp = e.contentHash ? path.join(U.STICKERS_DIR, `${e.contentHash}.webp`) : null;
      if (fp && fs.existsSync(fp)) {
        try {
          await sock.sendMessage(groupJid, { sticker: fs.readFileSync(fp) });
          await sock.sendMessage(groupJid, { text: `→ ${U.getPrefix() + e.cmd.slice(1)}` });
        } catch (err) {}
      } else {
        await sock.sendMessage(groupJid, { text: `(${(e.fileSha || '').slice(0, 8)}...) → ${U.getPrefix() + e.cmd.slice(1)}` });
      }
    }
  },
};
