const fs = require('fs');
const path = require('path');
const U = require('../lib/utils');
const ImageBans = require('../lib/imagebans');
const ImageHash = require('../lib/imagehash');

// La dueña principal (y owners) banea en todos los grupos; los admins solo en su grupo.
module.exports = {
  name: 'banimagen',
  aliases: ['banimage'],
  run: async ({ msg, groupJid, senderJid, senderPn, isAdmin, args, reply }) => {
    const global = U.esDuenaPrincipal(senderJid, senderPn);
    if (!global && !isAdmin) return reply({ text: '🔒 Solo admins del grupo o la creadora pueden banear imágenes.' });
    const nowarn = (args || []).some(a => a.toLowerCase() === 'nowarn');
    const imagen = msg.message?.imageMessage || msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;
    if (!imagen) return reply({ text: 'Responde a una imagen con !banimagen (o envía una imagen con !banimagen en el pie de foto)' });
    let hash;
    try {
      const buf = await U.downloadImageBuffer(imagen);
      hash = U.sha256Hex(buf);
      fs.writeFileSync(path.join(U.IMAGES_DIR, `${hash}.jpg`), buf);
      await ImageHash.registrar(hash, buf);
    } catch (e) {
      console.error('[BANIMAGEN-DOWNLOAD]', e.message);
      return reply({ text: '❌ No pude descargar la imagen.' });
    }
    const entrada = nowarn ? { nowarn: true } : true;
    if (global) ImageBans.banearGlobal([hash], entrada);
    else ImageBans.banearGrupo(groupJid, [hash], entrada);
    const alcance = global ? 'en todos los grupos' : 'en este grupo';
    return reply({ text: `🚫 Imagen baneada ${alcance}.` });
  },
};
