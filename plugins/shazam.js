const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const { exponerBuffer } = require('../lib/tunel');
const { consultar } = require('../lib/stellarwa');
const { oggDeStickerCitado } = require('../lib/audiosticker');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

async function descargar(mensaje, tipo) {
  const stream = await downloadContentFromMessage(mensaje, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

const MAX_RESULTADOS = 3;
const dato = (valor, etiqueta) => (valor && valor !== '-' ? `\n${etiqueta}: ${valor}` : '');

// Lista de coincidencias: { data: [{ title, artist, genres, duration, release_date, url: [] }] }
function formatear(json) {
  if (!Array.isArray(json.data) || json.data.length === 0) {
    return `No encontré coincidencias.`;
  }
  return json.data.slice(0, MAX_RESULTADOS).map(c => {
    const enlaces = (c.url || []).map(u => `🔗 ${u}`).join('\n');
    return `*${c.title}* — ${c.artist}` +
      dato(c.album !== c.title ? c.album : null, 'Álbum') +
      dato(c.genres, 'Género') +
      dato(c.duration, 'Duración') +
      dato(c.release_date, 'Lanzamiento') +
      (enlaces ? `\n${enlaces}` : '');
  }).join('\n\n').slice(0, 3000);
}

module.exports = {
  name: 'shazam',
  public: true,
  run: async ({ msg, args, reply }) => {
    const url = args.find(a => /^https?:\/\//.test(a));
    const contexto = msg.message?.extendedTextMessage?.contextInfo || msg.message?.stickerMessage?.contextInfo;
    const quoted = contexto?.quotedMessage;
    const audio = (quoted || msg.message || {}).audioMessage;
    const esSticker = !!quoted && !audio;
    if (!url && !audio && !esSticker) return reply({ text: 'Uso: responde a un audio o sticker con sonido con *!shazam*, o usa *!shazam <url>*.' });

    const base = path.join(U.TMP_DIR, `shazam-${Date.now()}`);
    const entrada = `${base}.in`;
    const salida = `${base}.mp3`;
    let tunel = null;
    try {
      let fuente = url;
      if (!url) {
        if (!ff.FFMPEG) throw new Error('ffmpeg no está instalado en el servidor');
        let ogg;
        if (audio) ogg = await descargar(audio, 'audio');
        else ogg = (await oggDeStickerCitado(quoted))?.ogg;
        if (!ogg) throw new Error('ese sticker no tiene audio guardado (los stickers con sonido se guardan al llegar directos al grupo)');
        fs.writeFileSync(entrada, ogg);
        await ff.runFFmpeg(['-i', entrada, '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3', salida], '-');
        tunel = await exponerBuffer(fs.readFileSync(salida), 'audio/mpeg');
        fuente = tunel.url;
      }
      const resultado = await consultar('/tools/whatmusic', { url: fuente });
      if (resultado.buffer) throw new Error('la API devolvió un archivo en lugar de datos de la canción');
      return reply({ text: `🎵 ${formatear(resultado.json)}` });
    } catch (e) {
      console.error('[SHAZAM]', e.message);
      await reply({ text: `❌ !shazam falló: ${e.message}` });
    } finally {
      tunel?.cerrar();
      fs.rmSync(entrada, { force: true });
      fs.rmSync(salida, { force: true });
    }
  },
};
