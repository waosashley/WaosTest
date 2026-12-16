const U = require('../lib/utils');
const StickerRemove = require('../lib/stickerremove');
const path = require('path');
const fs = require('fs');
module.exports = {
  name: 'sremove',
  run: async ({ groupJid, msg, args, sock, reply }) => {
    if (!groupJid.endsWith('@g.us')) return reply({ text: 'Este comando solo funciona en grupos.' });
    const sub = (args[0] || '').toLowerCase();
    const uso = `Uso: ${U.getPrefix()}sremove add|del (responde a un sticker), ${U.getPrefix()}sremove list, ${U.getPrefix()}sremove on|off`;
    if (!['add', 'del', 'list', 'on', 'off'].includes(sub)) return reply({ text: uso });

    if (sub === 'on' || sub === 'off') {
      StickerRemove.setActivo(groupJid, sub === 'on');
      return reply({ text: `✅ Sticker de borrado ${sub === 'on' ? 'activado' : 'apagado'} en este grupo.` });
    }

    if (sub === 'list') {
      const lista = StickerRemove.listar(groupJid);
      const estado = StickerRemove.activo(groupJid) ? 'activado' : 'apagado';
      if (!lista.length) return reply({ text: `No hay stickers de borrado en este grupo (${estado}).` });
      await sock.sendMessage(groupJid, { text: `Stickers de borrado (sremove): ${lista.length} · ${estado}` });
      for (const e of lista) {
        const fp = e.contentHash ? path.join(U.STICKERS_DIR, `${e.contentHash}.webp`) : null;
        if (fp && fs.existsSync(fp)) {
          await sock.sendMessage(groupJid, { sticker: fs.readFileSync(fp) }).catch(() => {});
        } else {
          await sock.sendMessage(groupJid, { text: `(${e.fileSha.slice(0, 8)}...)` });
        }
      }
      return;
    }

    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = q?.stickerMessage;
    if (!sticker?.fileSha256) return reply({ text: `Responde a un sticker con ${U.getPrefix()}sremove ${sub}` });
    const fileSha = U.hashToHex(sticker.fileSha256);
    let contentHash = null;
    try {
      const buf = await U.downloadStickerBuffer(sticker);
      contentHash = U.sha256Hex(buf);
      fs.writeFileSync(path.join(U.STICKERS_DIR, `${contentHash}.webp`), buf);
    } catch (e) {}
    const entry = { fileSha, contentHash };

    if (sub === 'add') {
      StickerRemove.registrar(groupJid, entry);
      return reply({ text: '✅ Sticker de borrado registrado: borrará el mensaje citado y a sí mismo.' });
    }
    const existente = StickerRemove.entradaEn(groupJid, [fileSha, contentHash]);
    if (!existente) return reply({ text: 'Ese sticker no es de borrado en este grupo.' });
    StickerRemove.quitar(groupJid, existente);
    return reply({ text: '✅ Sticker de borrado eliminado.' });
  },
};
