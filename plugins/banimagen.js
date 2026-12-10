const fs = require('fs');
const path = require('path');
const U = require('../lib/utils');
const ImageBans = require('../lib/imagebans');
const ImageHash = require('../lib/imagehash');

// La dueña principal (y VIP) banea en todos los grupos; los admins solo en su grupo.
// Si se responde a una imagen de un álbum, se banean todas las imágenes de ese álbum.
module.exports = {
  name: 'banimagen',
  run: async ({ msg, groupJid, senderJid, senderPn, isAdmin, args, reply }) => {
    const global = U.esDuenaPrincipal(senderJid, senderPn);
    if (!global && !isAdmin) return reply({ text: '🔒 Solo admins del grupo o la creadora pueden banear imágenes.' });
    const nowarn = (args || []).some(a => a.toLowerCase() === 'nowarn');
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const imagenPropia = msg.message?.imageMessage;
    const imagenCitada = ctx?.quotedMessage?.imageMessage;
    const base = imagenCitada || imagenPropia;
    if (!base) return reply({ text: 'Responde a una imagen con !banimagen (o envía una imagen con !banimagen en el pie de foto)' });

    let imagenes = ctx?.stanzaId ? ImageBans.delAlbum(groupJid, ctx.stanzaId) : [];
    if (!imagenes.includes(base)) imagenes = [base, ...imagenes];
    if (imagenPropia && !imagenes.includes(imagenPropia)) imagenes.push(imagenPropia);

    const hashes = [];
    let fallos = 0;
    for (const imagen of imagenes) {
      try {
        const buf = await U.downloadImageBuffer(imagen);
        const hash = U.sha256Hex(buf);
        fs.writeFileSync(path.join(U.IMAGES_DIR, `${hash}.jpg`), buf);
        await ImageHash.registrar(hash, buf);
        if (!hashes.includes(hash)) hashes.push(hash);
      } catch (e) {
        fallos++;
        console.error('[BANIMAGEN-DOWNLOAD]', e.message);
      }
    }
    if (!hashes.length) return reply({ text: '❌ No pude descargar la imagen.' });

    const entrada = nowarn ? { nowarn: true } : true;
    if (global) ImageBans.banearGlobal(hashes, entrada);
    else ImageBans.banearGrupo(groupJid, hashes, entrada);
    const alcance = global ? 'en todos los grupos' : 'en este grupo';
    const cuenta = hashes.length > 1 ? `${hashes.length} imágenes baneadas` : 'Imagen baneada';
    const aviso = fallos ? ` (${fallos} no se pudieron descargar)` : '';
    return reply({ text: `🚫 ${cuenta} ${alcance}${aviso}.` });
  },
};
