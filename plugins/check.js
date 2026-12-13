const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');
const StickerHash = require('../lib/stickerhash');
const ImageBans = require('../lib/imagebans');
const ImageHash = require('../lib/imagehash');

// Replica las mismas comprobaciones que index.js aplica antes de borrar un mensaje
module.exports = {
  name: 'check',
  run: async ({ groupJid, msg, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const q = ctx?.quotedMessage;
    if (!q) return reply({ text: 'Uso: responde a un mensaje con !check' });

    const autor = ctx.participant;
    if (autor && U.isBotOwner(autor) && !U.estaSinProteccion(autor)) {
      return reply({ text: '👑 El autor es owner del bot: sus mensajes no se borran.' });
    }

    const motivos = [];

    const texto = q.conversation || q.extendedTextMessage?.text || '';
    if (texto) {
      const propias = (autor && U.bannedWords[`${groupJid}:${autor}`]) || [];
      const palabraUsuario = propias.find(w => U.normalizeText(texto).includes(U.normalizeText(w)));
      if (palabraUsuario) motivos.push(`Palabra baneada para este usuario: "${palabraUsuario}"`);

      const palabraGrupo = (U.groupBannedWords[groupJid] || []).find(w => U.contieneBaneada(texto, w));
      if (palabraGrupo) motivos.push(`Palabra baneada en el grupo: "${palabraGrupo}"`);
    }

    try {
      if (q.stickerMessage?.fileSha256) {
        const buffer = await U.downloadStickerBuffer(q.stickerMessage);
        const hashes = [
          U.hashToHex(q.stickerMessage.fileSha256),
          U.sha256Hex(buffer),
          ...(await StickerHash.esBaneadoVisual(buffer)),
        ];
        if (hashes.some(h => StickerBans.entradaEn(groupJid, h))) motivos.push('Sticker baneado');
      }
    } catch (e) { console.error('[CHECK-STICKER]', e.message); }

    try {
      if (q.imageMessage && ImageBans.hayBaneos()) {
        const buffer = await U.downloadImageBuffer(q.imageMessage);
        const hashes = [U.sha256Hex(buffer), ...(await ImageHash.esBaneadoVisual(buffer))];
        if (hashes.some(h => ImageBans.entradaEn(groupJid, h))) motivos.push('Imagen baneada');
      }
    } catch (e) { console.error('[CHECK-IMAGEN]', e.message); }

    if (!motivos.length) {
      return reply({ text: '✅ Ese mensaje no coincide con ningún baneo.' });
    }
    return reply({ text: `🚫 Mensaje baneado:\n${motivos.map(m => `- ${m}`).join('\n')}` });
  },
};
