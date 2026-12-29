// !loquendo — orden de motores: Fish Audio (API, si hay clave) → MBROLA local (nostálgico
// auténtico) → espeak-ng puro → EdgeTTS. Si la API falla o no hay clave, la voz robótica
// local cubre el turno sin drama.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { randomBytes } = require('crypto');
const { EdgeTTS } = require('node-edge-tts');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { hayClave } = require('../lib/fishaudio');
const { registrar, vozFish, aOgg } = require('../lib/voz-fish');

const VOZ = 'bcdc2d4b044d4a6992d9260ce16715eb'; // "Loquendo", voz pública de fish.audio
const RESPALDO_EDGE = 'es-ES-AlvaroNeural';
const MAX_CARACTERES = 700;

// ── Parámetros del "Jorge casero" (voz local nostálgica) ──
const VOZ_MBROLA = 'mb/mb-es2';
const RATE = 150;
const PITCH = 32;
const GAP = 6;
const FILTER_LOQUENDO =
  'highpass=f=85,' +
  'lowpass=f=7800,' +
  'acompressor=ratio=6:attack=8:release=90:threshold=-18dB,' +
  'acrusher=bits=12:mode=log:aa=0.45,' +
  'equalizer=f=180:t=q:w=1:g=2,' +
  'equalizer=f=3200:t=q:w=1.4:g=-1.5,' +
  'volume=1.35';

function temp(name) {
  return path.join(U.TMP_DIR, `${randomBytes(5).toString('hex')}_${name}`);
}

function correr(bin, args, escribirStdin) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['pipe', 'inherit', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.stdin.on('error', () => {});
    p.on('error', reject);
    p.on('close', code => (code === 0 ? resolve() : reject(new Error(`${bin} exit=${code}: ${err.slice(0, 160)}`))));
    if (escribirStdin) escribirStdin(p.stdin);
  });
}

/** MBROLA clásico (timbre Loquendo de la vieja escuela). Devuelve path del WAV. */
async function sintetizarMbrola(texto) {
  const wav = temp('loq_mbrola.wav');
  await correr('espeak-ng', ['-v', VOZ_MBROLA, '-s', String(RATE), '-p', String(PITCH), '-g', String(GAP), '-w', wav],
    stdin => stdin.end(texto, 'utf8'));
  if (!fs.existsSync(wav)) throw new Error('espeak-ng no generó el WAV');
  return wav;
}

async function porFish(texto) {
  if (!hayClave()) return null;
  return vozFish({ texto, emocion: 'normal' }, VOZ).catch(e => {
    console.error('[LOQUENDO] Fish Audio falló, caigo a lo local:', e.message);
    return null;
  });
}

async function porMbrola(texto) {
  const wav = await sintetizarMbrola(texto);
  const audio = await aOgg(['-f', 'wav'], stdin => {
    stdin.end(require('fs').readFileSync(wav));
  }, FILTER_LOQUENDO);
  fs.rmSync(wav, { force: true });
  return audio;
}

async function porEspeakSolo(texto) {
  const wav = temp('loq_espeak.wav');
  await correr('espeak-ng', ['-v', 'es', '-s', String(RATE), '-p', String(PITCH), '-g', String(GAP), '-w', wav],
    stdin => stdin.end(texto, 'utf8'));
  const audio = await aOgg(['-f', 'wav'], stdin => {
    stdin.end(fs.readFileSync(wav));
  }, FILTER_LOQUENDO);
  fs.rmSync(wav, { force: true });
  return audio;
}

async function porEdge(texto) {
  const mp3 = temp('loq_edge.mp3');
  try {
    await new EdgeTTS({ voice: RESPALDO_EDGE, lang: 'es-ES' }).ttsPromise(texto, mp3);
    return await aOgg([], stdin => { stdin.end(fs.readFileSync(mp3)); });
  } finally {
    fs.rmSync(mp3, { force: true });
  }
}

module.exports = registrar({
  name: 'loquendo',
  nombre: 'Loquendo',
  origen: 'la voz robótica de los videos viejos de YouTube',
  contexto: 'No es una persona, sino la voz de sintetizador de los videos en español de YouTube de alrededor de 2009. Habla seco, literal y sin emoción, lo que hace graciosas sus quejas y sarcasmos. Nostálgico de esa época.',
  voz: VOZ,
  public: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const texto = args.join(' ').trim();
    if (!/[\p{L}\p{N}]/u.test(texto)) return reply({ text: U.aPrefijo(`Uso: *!loquendo <texto>* (máx. ${MAX_CARACTERES} caracteres)`) });
    if (texto.length > MAX_CARACTERES) return reply({ text: `⚠️ Texto muy largo (máx. ${MAX_CARACTERES}).` });
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });

    // Orden: 1º API (si hay clave) → 2º MBROLA local → 3º espeak → 4º EdgeTTS
    const intentos = [
      ['fish',   () => porFish(texto)],
      ['mbrola', () => porMbrola(texto)],
      ['espeak', () => porEspeakSolo(texto)],
      ['edge',   () => porEdge(texto)],
    ];

    let audio = null;
    const usados = [];
    for (const [nombre, fn] of intentos) {
      try {
        audio = await fn();
      } catch (e) {
        console.error(`[LOQUENDO] motor ${nombre} falló:`, e.message);
      }
      if (audio) { usados.push(nombre); break; }
      usados.push(nombre + '✗');
    }

    if (!audio) {
      return reply({ text: `❌ Ningún motor de voz respondió (${usados.join(' → ')}).` });
    }
    if (usados[0].endsWith('✗')) {
      console.log('[LOQUENDO] fallback chain:', usados.join(' → '), '→ éxito con', usados.find(u => !u.endsWith('✗')));
    }

    await sock.sendMessage(groupJid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
  },
});
