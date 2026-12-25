const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const teto = require('../lib/teto');
const { fishTTS, hayClave } = require('../lib/fishaudio');
const { separarEmocion, interpretar } = require('../lib/teto-emocion');
const { spawn } = require('child_process');

const VOZ_FISH = '42f70c38fa054b65a6baecd4f817d696'; // "Kasane Teto", voz pública de fish.audio
const ETIQUETAS = {
  normal: '', feliz: '[happy, cheerful] ', triste: '[sad, soft voice] ', sorprendida: '[surprised, excited] ',
  asustada: '[scared, trembling voice] ', enojada: '[angry] ',
};
// Los textos más largos los lee la voz local: así nadie gasta el saldo de Fish Audio con un mensaje enorme.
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

async function vozFish({ texto, emocion }) {
  const wav = await fishTTS(ETIQUETAS[emocion] + texto, { voz: VOZ_FISH, velocidad: emocion === 'triste' ? 0.92 : 1 });
  return aOgg([], stdin => { stdin.end(wav); });
}

// Voz UTAU, generada en el servidor.
const vozLocal = lectura => aOgg(['-f', 's16le', '-ar', String(teto.SR), '-ac', '1'], stdin => teto.hablar(lectura, stdin));

// La voz local no tiene límite de texto, pero va de una en una: varios textos enormes a la vez saturarían el servidor.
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
      let audio = null;
      if (hayClave() && lectura.texto.length <= MAX_FISH && /[\p{L}\p{N}]/u.test(texto)) {
        audio = await vozFish(lectura).catch(e => { console.error('[TETO] Fish Audio falló, uso la voz local:', e.message); return null; });
      }
      if (!audio) {
        const mio = turno.then(() => vozLocal(lectura));
        turno = mio.catch(() => {});
        audio = await mio;
      }
      if (!audio) return reply({ text: '⚠️ Teto no encontró nada que leer en ese texto.' });
      await sock.sendMessage(groupJid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[TETO]', e);
      await reply({ text: `❌ No pude generar la voz de Teto. (${e.message})` });
    }
  },
};
