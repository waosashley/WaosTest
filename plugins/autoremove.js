const fs = require('fs');
const path = require('path');
const AR = require('../lib/autoremove');
const U = require('../lib/utils');

const USO = 'Uso (responde a un sticker en add/del):\n*!autoremove add*\n*!autoremove del*\n*!autoremove list*';

// Solo admins (el comando no es público). Al enviar un sticker de la lista, se borra el mensaje citado y el sticker.
module.exports = {
  name: 'autoremove',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();
    const global = U.esDuenaPrincipal(senderJid, senderPn);

    if (sub === 'list') {
      const entradas = AR.listar(groupJid);
      if (!entradas.length) return reply({ text: 'ℹ️ No hay stickers de autoborrado en este grupo.' });
      const destino = senderPn || senderJid;
      await sock.sendMessage(destino, { text: `🗑️ Autoborrado en este grupo: ${entradas.length}` });
      for (const [i, e] of entradas.entries()) {
        const fp = e.contentHash ? path.join(U.STICKERS_DIR, `${e.contentHash}.webp`) : null;
        if (fp && fs.existsSync(fp)) await sock.sendMessage(destino, { sticker: fs.readFileSync(fp) }).catch(() => {});
        await sock.sendMessage(destino, { text: `#${i + 1}${e.global ? ' 🌍 global' : ''}` }).catch(() => {});
      }
      return reply({ text: '📩 Te envié la lista por privado.' });
    }

    if (sub !== 'add' && sub !== 'del') return reply({ text: USO });

    const sticker = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.stickerMessage;
    if (!sticker?.fileSha256) return reply({ text: USO });
    const buffer = await U.downloadStickerBuffer(sticker).catch(() => null);

    if (sub === 'add') {
      if (!AR.agregar(groupJid, sticker, buffer, global)) return reply({ text: 'ℹ️ Ese sticker ya tiene autoborrado aquí.' });
      return reply({ text: global
        ? '🌍 Autoborrado global activado: aplica en todos los grupos.'
        : '🗑️ Autoborrado activado para ese sticker en este grupo.' });
    }
    const resultado = AR.quitar(groupJid, sticker, buffer, global);
    if (resultado === 'global') return reply({ text: '🔒 Ese sticker es global. Solo la dueña puede quitarlo.' });
    if (resultado === 'none') return reply({ text: 'ℹ️ Ese sticker no tiene autoborrado en este grupo.' });
    return reply({ text: '✅ Autoborrado desactivado para ese sticker.' });
  },
};
