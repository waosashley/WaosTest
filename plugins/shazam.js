const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const { exponerBuffer } = require('../lib/tunel');
const { consultar } = require('../lib/stellarwa');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');

async function descargar(mensaje, tipo) {
  const stream = await downloadContentFromMessage(mensaje, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

// Quita los campos de cabecera de la API y deja el resultado para mostrarlo como texto
function formatear(json) {
  const { status, creator, ...datos } = json;
  const texto = typeof datos.result === 'string' ? datos.result : JSON.stringify(datos.result ?? datos, null, 2);
  return texto.slice(0, 3000);
}

module.exports = {
  name: 'shazam',
  public: true,
  run: async ({ msg, args, reply }) => {
    const url = args.find(a => /^https?:\/\//.test(a));
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const audio = (contexto?.quotedMessage || msg.message || {}).audioMessage;
    if (!url && !audio) return reply({ text: 'Uso: responde a un audio con *!shazam* o usa *!shazam <url>*.' });

    const base = path.join(U.TMP_DIR, `shazam-${Date.now()}`);
    const entrada = `${base}.in`;
    const salida = `${base}.mp3`;
    let tunel = null;
    try {
      let fuente = url;
      if (!url) {
        if (!ff.FFMPEG) throw new Error('ffmpeg no está instalado en el servidor');
        fs.writeFileSync(entrada, await descargar(audio, 'audio'));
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
