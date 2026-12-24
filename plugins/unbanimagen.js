const U = require('../lib/utils');
const ImageBans = require('../lib/imagebans');
const ImageHash = require('../lib/imagehash');

// La dueña principal (y owners) quita el baneo global; los admins solo lo levantan en su grupo.
module.exports = {
  name: 'unbanimagen',
  run: async ({ msg, groupJid, senderJid, senderPn, isAdmin, reply }) => {
    const global = U.esDuenaPrincipal(senderJid, senderPn);
    if (!global && !isAdmin) return reply({ text: '🔒 Solo admins del grupo o la creadora pueden desbanear imágenes.' });
    const imagen = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;
    if (!imagen) return reply({ text: 'Responde a la imagen con !unbanimagen' });
    const hash = U.sha256Hex(await U.downloadImageBuffer(imagen));

    if (global) ImageBans.desbanearGlobal([hash]);
    const { quitadoDelGrupo, levantadoGlobal } = ImageBans.desbanearGrupo(groupJid, [hash]);
    if (!ImageBans.estaBaneadoEnAlgunLado(hash)) ImageHash.quitar(hash);

    if (global) return reply({ text: '✅ Imagen desbaneada en todos los grupos.' });
    if (levantadoGlobal) return reply({ text: '✅ Imagen desbaneada en este grupo (sigue baneada globalmente en el resto).' });
    if (quitadoDelGrupo) return reply({ text: '✅ Imagen desbaneada en este grupo.' });
    return reply({ text: 'ℹ️ Esa imagen no estaba baneada en este grupo.' });
  },
};
