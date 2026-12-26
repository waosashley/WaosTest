// Mezcla varias voces en una sola nota de voz, con réplicas que pueden pisarse.
const ff = require('./ffmpeg');
const { spawn } = require('child_process');
const { aOgg } = require('./voz-fish');

const RATE = 48000;
const VOLUMEN = 0.12; // volumen medio al que se iguala cada voz
const TECHO = 0.95;
const MAX_SOLAPE_S = 0.9;
const seg = s => Math.round(s * RATE);

// Audio en cualquier formato → muestras mono, sin el silencio del principio ni del final
function decodificar(audio) {
  const recorte = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03';
  return new Promise((resolve, reject) => {
    const p = spawn(ff.FFMPEG, ['-v', 'error', '-i', 'pipe:0', '-af', `${recorte},areverse,${recorte},areverse`,
      '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { timeout: 30000 });
    const trozos = [];
    p.stdout.on('data', d => trozos.push(d));
    p.stderr.resume();
    p.stdin.on('error', () => {});
    p.on('error', reject);
    p.on('close', c => {
      if (c !== 0) return reject(new Error('ffmpeg no pudo leer una de las voces'));
      const b = Buffer.concat(trozos);
      const m = new Float32Array(b.length >> 1);
      for (let i = 0; i < m.length; i++) m[i] = b.readInt16LE(i * 2) / 32768;
      resolve(m);
    });
    p.stdin.end(audio);
  });
}

// Muestra en la que entra cada réplica. union: 'encima' interrumpe a la anterior, 'juntas' empieza a la vez que ella. pausa: segundos de silencio antes.
function colocar(replicas) {
  const inicios = [];
  let fin = 0;
  replicas.forEach(({ largo, union, pausa = 0 }, i) => {
    let inicio = i ? fin + seg(0.12 + (i % 3) * 0.1 + pausa) : 0;
    if (i && union === 'encima') inicio = fin - Math.min(seg(MAX_SOLAPE_S), Math.round(Math.min(replicas[i - 1].largo, largo) * 0.4));
    if (i && union === 'juntas') inicio = inicios[i - 1] + seg(0.08);
    inicios.push(inicio);
    fin = Math.max(fin, inicio + largo);
  });
  return { inicios, total: fin };
}

// voces: [{ audio: Buffer, union, pausa }] → nota de voz en ogg
async function mezclar(voces) {
  const pistas = await Promise.all(voces.map(v => decodificar(v.audio)));
  const { inicios, total } = colocar(pistas.map((p, i) => ({ largo: p.length, union: voces[i].union, pausa: voces[i].pausa })));
  if (!total) throw new Error('la escena quedó sin sonido');
  const mezcla = new Float32Array(total);
  pistas.forEach((p, k) => {
    let suma = 0;
    for (const x of p) suma += x * x;
    const ganancia = Math.min(4, VOLUMEN / (Math.sqrt(suma / p.length) || 1));
    for (let i = 0; i < p.length; i++) mezcla[inicios[k] + i] += p[i] * ganancia;
  });
  let pico = 0;
  for (const x of mezcla) pico = Math.max(pico, Math.abs(x));
  const ajuste = pico > TECHO ? TECHO / pico : 1;
  const pcm = Buffer.alloc(total * 2);
  for (let i = 0; i < total; i++) pcm.writeInt16LE(Math.round(mezcla[i] * ajuste * 32767), i * 2);
  return aOgg(['-f', 's16le', '-ar', String(RATE), '-ac', '1'], stdin => { stdin.end(pcm); });
}

module.exports = { mezclar, colocar, RATE };
