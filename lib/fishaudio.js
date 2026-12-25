// Texto a voz con Fish Audio (https://docs.fish.audio). Necesita la variable FISH_API_KEY.
const path = require('path');
const { DATA_DIR, leerJSON, guardarJSON } = require('./datos');

const URL_TTS = 'https://api.fish.audio/v1/tts';
// Ojo: un nombre de modelo mal escrito NO da error, se cobra como s3-pro.
const MODELOS = { free: 's3-pro-free', paid: 's3-pro' };
const ARCHIVO = path.join(DATA_DIR, 'fishaudio.json');
const TIMEOUT_MS = 90000;
const ERRORES = {
  401: 'la clave FISH_API_KEY no es válida',
  402: 'la cuenta de Fish Audio no tiene saldo',
  429: 'Fish Audio está ocupado, prueba en un momento',
};

// Ante cualquier duda, gratis.
const modoActual = () => (leerJSON(ARCHIVO, {}).modo === 'paid' ? 'paid' : 'free');
const cambiarModo = modo => guardarJSON(ARCHIVO, { modo });
const hayClave = () => !!process.env.FISH_API_KEY;

// Devuelve el audio en WAV.
async function fishTTS(texto, { voz, velocidad = 1 }) {
  if (!hayClave()) throw new Error('falta la variable FISH_API_KEY en el servidor');
  const res = await fetch(URL_TTS, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.FISH_API_KEY}`, model: MODELOS[modoActual()] },
    body: JSON.stringify({ text: texto, reference_id: voz, format: 'wav', language: 'es-MX', prosody: { speed: velocidad } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const detalle = await res.json().catch(() => null);
    throw new Error(ERRORES[res.status] || `Fish Audio: ${String(detalle?.message || `HTTP ${res.status}`).slice(0, 200)}`);
  }
  const audio = Buffer.from(await res.arrayBuffer());
  if (!audio.length) throw new Error('Fish Audio no devolvió audio');
  return audio;
}

module.exports = { fishTTS, hayClave, modoActual, cambiarModo, MODELOS };
