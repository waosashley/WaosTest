const fs = require('fs');
const path = require('path');
const U = require('../lib/utils');
const ImageBans = require('../lib/imagebans');

// Envía por privado las imágenes baneadas en este grupo. Solo admins o la dueña.
module.exports = {
  name: 'bannedimages',
  aliases: ['imagenesbaneadas'],
  run: async ({ senderJid, senderPn, isAdmin, groupJid, sock, reply }) => {
    if (!isAdmin && !U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo admins del grupo o la creadora pueden ver las imágenes baneadas.' });
    const hashes = ImageBans.listarEn(groupJid);
    if (!hashes.length) return reply({ text: 'No hay imágenes baneadas en este grupo.' });
    await sock.sendMessage(senderJid, { text: `Imágenes baneadas en este grupo: ${hashes.length}` });
    for (const h of hashes) {
      const fp = path.join(U.IMAGES_DIR, `${h}.jpg`);
      if (!fs.existsSync(fp)) continue;
      try { await sock.sendMessage(senderJid, { image: fs.readFileSync(fp) }); } catch (e) {}
    }
    await reply({ text: '📩 Te envié las imágenes baneadas por privado.' });
  },
};
