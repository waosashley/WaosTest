const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const subirArchivo = require('../lib/uploadimage');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

async function descargar(mensaje, tipo) {
  const stream = await downloadContentFromMessage(mensaje, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

module.exports = {
  name: 'audiolink',
  public: false,
  run: async ({ msg, reply }) => {
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const audio = (contexto?.quotedMessage || msg.message || {}).audioMessage;
    if (!audio) return reply({ text: 'Uso: responde a un audio con *!audiolink*.' });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    const base = path.join(U.TMP_DIR, `audiolink-${Date.now()}`);
    const entrada = `${base}.in`;
    const salida = `${base}.mp3`;
    await reply({ text: '🔗 Generando el enlace del audio en MP3...' });
    try {
      fs.writeFileSync(entrada, await descargar(audio, 'audio'));
      await ff.runFFmpeg(['-i', entrada, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', salida], '-');
      const enlace = await subirArchivo(fs.readFileSync(salida), 'audio/mpeg', 'mp3');
      await reply({ text: enlace });
    } catch (e) {
      console.error('[AUDIOLINK]', e.message);
      await reply({ text: `❌ !audiolink falló: ${e.message}` });
    } finally {
      fs.rmSync(entrada, { force: true });
      fs.rmSync(salida, { force: true });
    }
  },
};
