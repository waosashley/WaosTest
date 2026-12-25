// Notas de voz con emociones, a partir de Fish Audio.
const { spawn } = require('child_process');
const ff = require('./ffmpeg');
const { fishTTS } = require('./fishaudio');

const ETIQUETAS = {
  normal: '', feliz: '[happy, cheerful] ', triste: '[sad, soft voice] ', sorprendida: '[surprised, excited] ',
  asustada: '[scared, trembling voice] ', enojada: '[angry] ',
};
// Así nadie gasta el saldo de Fish Audio con un mensaje enorme.
const MAX_FISH = 2000;

// Convierte a nota de voz lo que `escribir` mande a ffmpeg. Devuelve null si `escribir` devuelve false.
async function aOgg(entrada, escribir) {
  const p = spawn(ff.FFMPEG, ['-v', 'error', ...entrada, '-i', 'pipe:0',
    '-ac', '1', '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-f', 'ogg', 'pipe:1']);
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
    if (await escribir(p.stdin) === false) { p.kill(); return null; }
  } catch (e) {
    p.kill();
    throw e;
  }
  return listo;
}

// lectura: { texto, emocion }; voz: id de una voz de fish.audio.
async function vozFish({ texto, emocion }, voz) {
  const wav = await fishTTS(ETIQUETAS[emocion] + texto, { voz, velocidad: emocion === 'triste' ? 0.92 : 1 });
  return aOgg([], stdin => { stdin.end(wav); });
}

module.exports = { vozFish, aOgg, MAX_FISH };
