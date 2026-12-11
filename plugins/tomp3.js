const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { obtenerAudioSticker } = require('../lib/audiosticker');

const execFileAsync = promisify(execFile);
const USO = 'Uso: responde a un sticker con audio con *!tomp3*';

// Sticker con sonido: el audio viaja dentro del sticker (audioStickerMessage), no como audioMessage suelto.
module.exports = {
  name: 'tomp3',
  public: true,
  run: async ({ sock, msg, groupJid, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo || msg.message?.stickerMessage?.contextInfo;
    const audio = obtenerAudioSticker(ctx?.quotedMessage);
    if (!audio) return reply({ text: USO });

    const id = crypto.randomBytes(6).toString('hex');
    const inPath = path.join(U.TMP_DIR, `${id}_in.ogg`);
    const outPath = path.join(U.TMP_DIR, `${id}_out.mp3`);
    try {
      const stream = await downloadContentFromMessage(audio, 'audio');
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      fs.writeFileSync(inPath, Buffer.concat(chunks));
      await execFileAsync('ffmpeg', ['-y', '-i', inPath, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', '-f', 'mp3', outPath]);
      await sock.sendMessage(groupJid, {
        audio: fs.readFileSync(outPath),
        mimetype: 'audio/mpeg',
        fileName: `sticker_${id}.mp3`,
      }, { quoted: msg });
    } catch (e) {
      console.error('[TOMP3]', e);
      return reply({ text: '❌ No se pudo extraer el audio del sticker.' });
    } finally {
      for (const f of [inPath, outPath]) { try { fs.unlinkSync(f); } catch (e) {} }
    }
  },
};
