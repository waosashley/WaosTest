const fs = require('fs');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { Shazam } = require('node-shazam');
const U = require('../lib/utils');

let ytm = null;
async function cargarYtm() {
  ytm ??= await import('../lib/ytmusic.mjs');
  return ytm;
}

async function descargar(mensaje, tipo) {
  const stream = await downloadContentFromMessage(mensaje, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

module.exports = {
  name: 'whatmusic',
  aliases: ['quemusica', 'quemusicaes', 'shazam'],
  public: true,
  run: async ({ sock, msg, groupJid, reply }) => {
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const origen = contexto?.quotedMessage || msg.message || {};
    const audio = origen.audioMessage;
    const video = origen.videoMessage;
    if (!audio && !video) return reply({ text: 'Uso: responde a un audio o video con *!shazam* para identificar la canción.' });

    await reply({ text: '🎧 Escuchando la canción...' });
    const shazam = new Shazam();
    const ruta = `${U.TMP_DIR}/shazam-${Date.now()}.${audio ? 'mp3' : 'mp4'}`;
    try {
      const buffer = await descargar(audio || video, audio ? 'audio' : 'video');
      fs.writeFileSync(ruta, buffer);
      const resultado = audio
        ? await shazam.fromFilePath(ruta, false, 'es')
        : await shazam.fromVideoFile(ruta, false, 'es');
      const track = resultado?.track;
      if (!track) return reply({ text: '❌ No pude identificar la canción.' });

      const { title, subtitle, genres, images } = track;
      const lib = await cargarYtm();
      const tema = await lib.searchMusic(`${title} ${subtitle || ''}`.trim(), 'songs').catch(() => null);
      const texto = `🎵 *${title || 'Desconocido'}*\n👤 ${subtitle || 'Desconocido'}\n🎼 ${genres?.primary || 'Sin género'}`
        + (tema?.url ? `\n🔗 ${tema.url}` : '');

      const portada = images?.coverart
        ? await fetch(images.coverart).then(r => r.arrayBuffer()).then(b => Buffer.from(b)).catch(() => null)
        : null;
      if (portada) await sock.sendMessage(groupJid, { image: portada, caption: texto }, { quoted: msg });
      else await reply({ text: texto });

      if (tema?.videoId) {
        const { buffer: mp3, mimeType } = await lib.getAudioBuffer(tema.videoId);
        await sock.sendMessage(groupJid, { audio: mp3, mimetype: mimeType || 'audio/mpeg' }, { quoted: msg });
      }
    } catch (e) {
      await reply({ text: `❌ No pude identificar la canción. (${e.message})` });
    } finally {
      fs.rmSync(ruta, { force: true });
    }
  },
};
