const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const teto = require('../lib/teto');
const { separarEmocion, interpretar } = require('../lib/teto-emocion');
const { spawn } = require('child_process');

// Texto → nota de voz ogg, o null si no hay nada que leer.
async function notaDeVoz(lectura) {
  const p = spawn(ff.FFMPEG, ['-v', 'error', '-f', 's16le', '-ar', String(teto.SR), '-ac', '1', '-i', 'pipe:0',
    '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-f', 'ogg', 'pipe:1']);
  const trozos = [];
  let err = '';
  p.stdout.on('data', d => trozos.push(d));
  p.stderr.on('data', d => { err += d; });
  p.stdin.on('error', () => {});
  const listo = new Promise((resolve, reject) => {
    p.on('error', reject);
    p.on('close', c => (c === 0 ? resolve(Buffer.concat(trozos)) : reject(new Error(err.trim().slice(0, 200) || 'ffmpeg falló'))));
  });
  listo.catch(() => {});
  try {
    if (!await teto.hablar(lectura, p.stdin)) { p.kill(); return null; }
  } catch (e) {
    p.kill();
    throw e;
  }
  return listo;
}

// Sin límite de texto, pero de uno en uno: varios textos enormes a la vez saturarían el servidor.
let turno = Promise.resolve();

module.exports = {
  name: 'teto',
  public: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const { emocion, texto } = separarEmocion(args.join(' '));
    if (!texto) {
      return reply({ text: U.aPrefijo('Uso: *!teto <texto>*\nLa IA elige la emoción, o la eliges tú: *!teto (triste) <texto>*\nEmociones: feliz, triste, sorprendida, asustada, enojada, normal') });
    }
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
    try {
      // Con la emoción escrita a mano no se consulta a la IA.
      const lectura = emocion ? { emocion, texto } : await interpretar(texto);
      const mio = turno.then(() => notaDeVoz(lectura));
      turno = mio.catch(() => {});
      const audio = await mio;
      if (!audio) return reply({ text: '⚠️ Teto no encontró nada que leer en ese texto.' });
      await sock.sendMessage(groupJid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[TETO]', e);
      await reply({ text: `❌ No pude generar la voz de Teto. (${e.message})` });
    }
  },
};
