const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');
const StickerHash = require('../lib/stickerhash');
const ImageBans = require('../lib/imagebans');
const ImageHash = require('../lib/imagehash');
const AudioBans = require('../lib/audiobans');
const { obtenerStickerMessage, obtenerAudioSticker } = require('../lib/audiosticker');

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
      if (palabraUsuario) motivos.push(`Palabra baneada para este usuario: "${palabraUsuario}" → quítala con !unbanword @usuario (quita todas sus palabras)`);

      const palabraGrupo = (U.groupBannedWords[groupJid] || []).find(w => U.contieneBaneada(texto, w));
      if (palabraGrupo) motivos.push(`Palabra baneada en el grupo (comando !banwordgroup): "${palabraGrupo}" → quítala con !unbanwordgroup ${palabraGrupo}`);
    }

    try {
      const audio = obtenerAudioSticker(q) || q.audioMessage || null;
      if (await AudioBans.baneoDeAudio(groupJid, audio)) {
        motivos.push('Audio baneado (comando !banaudio) → quítalo con !unbanaudio respondiendo al sticker o al audio. Si está baneado globalmente, solo la dueña lo quita en todos los grupos');
      }
    } catch (e) { console.error('[CHECK-AUDIO]', e.message); }

    const sticker = obtenerStickerMessage(q);
    try {
      if (sticker?.fileSha256) {
        const buffer = await U.downloadStickerBuffer(sticker);
        const hashes = [
          U.hashToHex(sticker.fileSha256),
          U.sha256Hex(buffer),
          ...(await StickerHash.esBaneadoVisual(buffer)),
        ];
        if (hashes.some(h => StickerBans.entradaEn(groupJid, h))) {
          motivos.push('Sticker baneado (comando !bansticker) → quítalo con !unbansticker respondiendo al sticker. Si está baneado globalmente, solo la dueña lo quita en todos los grupos');
        }
      }
    } catch (e) { console.error('[CHECK-STICKER]', e.message); }

    try {
      if (q.imageMessage && ImageBans.hayBaneos()) {
        const buffer = await U.downloadImageBuffer(q.imageMessage);
        const hashes = [U.sha256Hex(buffer), ...(await ImageHash.esBaneadoVisual(buffer))];
        if (hashes.some(h => ImageBans.entradaEn(groupJid, h))) {
          motivos.push('Imagen baneada (comando !banimagen) → quítala con !unbanimagen respondiendo a la imagen. Si está baneada globalmente, solo la dueña la quita en todos los grupos');
        }
      }
    } catch (e) { console.error('[CHECK-IMAGEN]', e.message); }

    if (!motivos.length) {
      return reply({ text: '✅ Ese mensaje no coincide con ningún baneo.' });
    }
    return reply({ text: `🚫 Mensaje baneado:\n${motivos.map(m => `- ${m}`).join('\n')}` });
  },
};
