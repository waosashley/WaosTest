// Prueba de voz natural: Edge TTS dice la frase en español y kNN-VC (https://github.com/bshall/knn-vc)
// le pone el timbre de Teto a partir de sus grabaciones oficiales. Los modelos viven fuera del repositorio
// porque la licencia de Teto no permite redistribuir su voz ni lo que se derive de ella.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { EdgeTTS } = require('node-edge-tts');
const U = require('../utils');
const ff = require('../ffmpeg');
const { separarEmocion, interpretar } = require('../teto-emocion');

const CARPETA = process.env.TETO_IA_DIR || '/root/teto-ia';
const PYTHON = path.join(CARPETA, 'venv/bin/python');
const VOZ = 'es-MX-DaliaNeural';
const MAX_CARACTERES = 500;
const LIMITE_MS = 4 * 60 * 1000;

// tono: semitonos; viveza: tamaño de la entonación; ritmo: velocidad de lectura.
const ESTILOS = {
  normal: { tono: 0, viveza: 1, ritmo: 'default' },
  feliz: { tono: 1.5, viveza: 1.4, ritmo: '+8%' },
  triste: { tono: -1.5, viveza: 0.6, ritmo: '-15%' },
  sorprendida: { tono: 3, viveza: 1.6, ritmo: '+5%' },
  asustada: { tono: 2, viveza: 1.1, ritmo: '+10%' },
  enojada: { tono: 0.5, viveza: 1.4, ritmo: '+8%' },
};

function ejecutar(programa, args, entrada, env = process.env) {
  return new Promise((resolve, reject) => {
    const p = spawn(programa, args, { env, timeout: LIMITE_MS });
    try { os.setPriority(p.pid, 10); } catch {}
    const trozos = [];
    let err = '';
    p.stdout.on('data', d => trozos.push(d));
    p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    p.stdin.on('error', () => {});
    p.on('error', reject);
    p.on('close', (c, senal) => (c === 0 ? resolve(Buffer.concat(trozos))
      : reject(new Error(senal ? 'tardó demasiado' : err.trim().split('\n').pop().slice(0, 200) || `${path.basename(programa)} falló`))));
    p.stdin.end(entrada);
  });
}

async function generar({ texto, emocion }) {
  const { tono, viveza, ritmo } = ESTILOS[emocion];
  const mp3 = path.join(U.TMP_DIR, `teto-${crypto.randomBytes(6).toString('hex')}.mp3`);
  let origen;
  try {
    await new EdgeTTS({ voice: VOZ, lang: 'es-MX', rate: ritmo, timeout: 30000 }).ttsPromise(texto, mp3);
    origen = await ejecutar(ff.FFMPEG, ['-v', 'error', '-i', mp3, '-f', 's16le', '-ac', '1', '-ar', '16000', 'pipe:1']);
  } finally {
    fs.promises.unlink(mp3).catch(() => {});
  }
  const pcm = await ejecutar(PYTHON, ['-IB', path.join(__dirname, 'teto-ia/convertir.py'), String(tono), String(viveza)],
    origen, { PATH: process.env.PATH, HOME: process.env.HOME, TETO_IA_DIR: CARPETA });
  return ejecutar(ff.FFMPEG, ['-v', 'error', '-f', 's16le', '-ar', '16000', '-ac', '1', '-i', 'pipe:0',
    '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-f', 'ogg', 'pipe:1'], pcm);
}

// De uno en uno: cada conversión ocupa casi todo el procesador.
let turno = Promise.resolve();

module.exports = async ({ sock, groupJid, msg, args, reply }) => {
  const { emocion, texto } = separarEmocion(args.join(' '));
  if (!/[\p{L}\p{N}]/u.test(texto)) return reply({ text: U.aPrefijo('Uso: *!test teto <texto>* o *!test teto (triste) <texto>*\nEmociones: feliz, triste, sorprendida, asustada, enojada, normal') });
  if (texto.length > MAX_CARACTERES) return reply({ text: `⚠️ En esta prueba el máximo es de ${MAX_CARACTERES} caracteres.` });
  if (!ff.FFMPEG || !fs.existsSync(PYTHON)) return reply({ text: '❌ La voz con IA no está instalada en este servidor.' });
  await sock.sendMessage(groupJid, { react: { text: '⏳', key: msg.key } }).catch(() => {});
  let final = '✅';
  try {
    const lectura = emocion ? { emocion, texto } : await interpretar(texto);
    lectura.texto = lectura.texto.replace(/\p{Extended_Pictographic}/gu, m => (/\d/.test(m) ? m : ''));
    const mio = turno.then(() => generar(lectura));
    turno = mio.catch(() => {});
    await sock.sendMessage(groupJid, { audio: await mio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
  } catch (e) {
    final = '❌';
    console.error('[TETO-IA]', e);
    await reply({ text: `❌ No pude generar la voz. (${e.message || e})` });
  }
  await sock.sendMessage(groupJid, { react: { text: final, key: msg.key } }).catch(() => {});
};
