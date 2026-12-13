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

// Todas las URLs http(s) de la respuesta, aunque estén anidadas
function todasLasUrls(valor, acumulado = []) {
  if (typeof valor === 'string') {
    if (/^https?:\/\//.test(valor)) acumulado.push(valor);
  } else if (valor && typeof valor === 'object') {
    for (const hijo of Object.values(valor)) todasLasUrls(hijo, acumulado);
  }
  return acumulado;
}

module.exports = {
  name: 'instrumental',
  aliases: ['instrument'],
  public: false,
  run: async ({ msg, groupJid, senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña del bot puede usar este comando.' });
    const contexto = msg.message?.extendedTextMessage?.contextInfo;
    const audio = (contexto?.quotedMessage || msg.message || {}).audioMessage;
    if (!audio) return reply({ text: 'Uso: responde a un audio con *!instrumental*.' });

    await reply({ text: '🎼 Separando la voz del instrumental (puede tardar hasta un minuto)...' });
    const base = path.join(U.TMP_DIR, `instrumental-${Date.now()}`);
    const entrada = `${base}.in`;
    const salida = `${base}.mp3`;
    try {
      if (!ff.FFMPEG) throw new Error('ffmpeg no está instalado en el servidor');
      fs.writeFileSync(entrada, await descargar(audio, 'audio'));
      await ff.runFFmpeg(['-i', entrada, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', salida], '-');
      const tunel = await exponerBuffer(fs.readFileSync(salida), 'audio/mpeg');
      const inicio = Date.now();
      let resultado;
      try {
        resultado = await consultar('/tools/vocalremover', { url: tunel.url });
      } finally {
        tunel.cerrar();
      }

      if (resultado.buffer) return reply({ audio: resultado.buffer, mimetype: 'audio/mpeg' });
      const urls = todasLasUrls(resultado.json);
      if (urls.length === 0) throw new Error(`sin archivo en la respuesta: ${JSON.stringify(resultado.json).slice(0, 300)}`);
      const etiquetas = ['Vocales', 'Instrumental'];
      for (const [indice, url] of urls.entries()) {
        let res = null;
        let viejo = false;
        for (let intento = 1; intento <= 12; intento++) {
          res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(90000) });
          const modificado = Date.parse(res.headers.get('last-modified') || '');
          viejo = res.ok && !Number.isNaN(modificado) && modificado < inicio;
          if (res.ok && !viejo) break;
          if (!res.ok && res.status !== 404) break;
          await new Promise(r => setTimeout(r, 8000));
        }
        if (viejo) console.warn('[INSTRUMENTAL] archivo anterior a la petición');
        if (!res.ok) throw new Error(`no pude descargar el archivo (HTTP ${res.status})`);
        const etiqueta = etiquetas[indice] || `Audio ${indice + 1}`;
        const citado = {
          key: { remoteJid: groupJid, fromMe: false, id: `FAKE${Date.now().toString(16).toUpperCase()}${indice}`, participant: senderJid },
          message: { conversation: etiqueta },
        };
        await reply({ audio: Buffer.from(await res.arrayBuffer()), mimetype: 'audio/mpeg' }, { quoted: citado });
      }
    } catch (e) {
      console.error('[INSTRUMENTAL]', e.message);
      await reply({ text: `❌ !instrumental falló: ${e.message}` });
    } finally {
      fs.rmSync(entrada, { force: true });
      fs.rmSync(salida, { force: true });
    }
  },
};
