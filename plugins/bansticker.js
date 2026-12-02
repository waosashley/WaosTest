const U = require('../lib/utils');
const { obtenerStickerMessage, obtenerAudioSticker, guardarAudioSticker } = require('../lib/audiosticker');
const StickerHash = require('../lib/stickerhash');
const path = require('path');
const fs = require('fs');
module.exports = {
  name: 'bansticker',
  run: async ({ msg, reply }) => {
    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = obtenerStickerMessage(q);
    if (!sticker?.fileSha256) return reply({ text: 'Responde a un sticker con !bansticker' });
    const fileSha = U.hashToHex(sticker.fileSha256);
    let contentHash = null;
    try {
      const buf = await U.downloadStickerBuffer(sticker);
      contentHash = U.sha256Hex(buf);
      fs.writeFileSync(path.join(U.STICKERS_DIR, `${contentHash}.webp`), buf);
      await StickerHash.registrar(contentHash, buf);
    } catch (e) { console.error('[BANSTICKER-DOWNLOAD]', e.message); }
    const audio = obtenerAudioSticker(q);
    let audioGuardado = false;
    if (audio && contentHash) {
      try { await guardarAudioSticker(contentHash, audio); audioGuardado = true; } catch (e) { console.error('[BANSTICKER-AUDIO]', e.message); }
    }
    const entry = U.stickerCommands[fileSha];
    if (entry) {
      if (entry.fileSha) delete U.stickerCommands[entry.fileSha];
      if (entry.contentHash) delete U.stickerCommands[entry.contentHash];
      U.saveJSON('stickerCommands.json', U.stickerCommands);
    }
    U.bannedStickers[fileSha] = true;
    if (contentHash) U.bannedStickers[contentHash] = true;
    U.saveJSON('bannedStickers.json', U.bannedStickers);
    const estado = !contentHash ? 'sin webp (no se pudo descargar)' : audioGuardado ? 'con audio guardado' : audio ? 'audio no guardado (error, mira los logs)' : 'sin audio detectado';
    return reply({ text: `🚫 Sticker baneado (${estado}).` });
  },
};
