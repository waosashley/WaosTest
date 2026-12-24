const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const teto = require('../lib/teto');
const { spawn } = require('child_process');

const MAX_CARACTERES = 300;

const aOgg = pcm => new Promise((resolve, reject) => {
  const p = spawn(ff.FFMPEG, ['-v', 'error', '-f', 's16le', '-ar', String(teto.SR), '-ac', '1', '-i', 'pipe:0',
    '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-f', 'ogg', 'pipe:1']);
  const trozos = [];
  let err = '';
  p.stdout.on('data', d => trozos.push(d));
  p.stderr.on('data', d => { err += d; });
  p.stdin.on('error', () => {});
  p.on('error', reject);
  p.on('close', c => (c === 0 ? resolve(Buffer.concat(trozos)) : reject(new Error(err.trim().slice(0, 200) || `ffmpeg salió con ${c}`))));
  p.stdin.end(pcm);
});

module.exports = {
  name: 'teto',
  public: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: U.aPrefijo(`Uso: *!teto <texto>* (máx. ${MAX_CARACTERES} caracteres)`) });
    if (texto.length > MAX_CARACTERES) return reply({ text: `⚠️ El texto es muy largo (máx. ${MAX_CARACTERES} caracteres).` });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
    try {
      const pcm = await teto.hablar(texto);
      if (!pcm) return reply({ text: '⚠️ Teto no encontró nada que leer en ese texto.' });
      await sock.sendMessage(groupJid, { audio: await aOgg(pcm), mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[TETO]', e);
      await reply({ text: `❌ No pude generar la voz de Teto. (${e.message})` });
    }
  },
};
