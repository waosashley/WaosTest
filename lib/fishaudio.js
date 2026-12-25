// Texto a voz con Fish Audio (https://docs.fish.audio). Necesita la variable FISH_API_KEY.
const path = require('path');
const { DATA_DIR, leerJSON, guardarJSON } = require('./datos');

const URL_TTS = 'https://api.fish.audio/v1/tts';
// Ojo: un nombre de modelo mal escrito NO da error, se cobra como s3-pro.
const MODELOS = { free: 's3-pro-free', paid: 's3-pro' };
const ARCHIVO = path.join(DATA_DIR, 'fishaudio.json');
// Suele tardar 1 o 2 segundos, pero a veces una petición se queda colgada: mejor cortarla pronto y repetirla.
const esperaPara = texto => Math.min(90000, 15000 + texto.length * 40);
const REINTENTABLES = new Set([429, 500, 502, 503, 504]);
const ERRORES = {
  401: 'la clave FISH_API_KEY no es válida',
  402: 'la cuenta de Fish Audio no tiene saldo',
  429: 'Fish Audio está ocupado, prueba en un momento',
};

// Ante cualquier duda, gratis.
const modoActual = () => (leerJSON(ARCHIVO, {}).modo === 'paid' ? 'paid' : 'free');
const cambiarModo = modo => guardarJSON(ARCHIVO, { modo });
const hayClave = () => !!process.env.FISH_API_KEY;

async function pedir(texto, voz) {
  const res = await fetch(URL_TTS, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.FISH_API_KEY}`, model: MODELOS[modoActual()] },
    body: JSON.stringify({ text: texto, reference_id: voz, format: 'wav', language: 'es-MX' }),
    signal: AbortSignal.timeout(esperaPara(texto)),
  });
  if (!res.ok) {
    const detalle = await res.json().catch(() => null);
    const error = new Error(ERRORES[res.status] || `Fish Audio: ${String(detalle?.message || `HTTP ${res.status}`).slice(0, 200)}`);
    error.definitivo = !REINTENTABLES.has(res.status);
    throw error;
  }
  const audio = Buffer.from(await res.arrayBuffer());
  if (!audio.length) throw new Error('Fish Audio no devolvió audio');
  return audio;
}

// Devuelve el audio en WAV. Si falla por algo pasajero, lo intenta una vez más.
async function fishTTS(texto, { voz, pausa = 1000 }) {
  if (!hayClave()) throw new Error('falta la variable FISH_API_KEY en el servidor');
  try {
    return await pedir(texto, voz);
  } catch (e) {
    if (e.definitivo) throw e;
    console.error('[FISH] Reintento:', e.message);
  }
  await new Promise(r => setTimeout(r, pausa));
  try {
    return await pedir(texto, voz);
  } catch (e) {
    throw e.name === 'TimeoutError' ? new Error('Fish Audio tardó demasiado en responder') : e;
  }
}

module.exports = { fishTTS, hayClave, modoActual, cambiarModo, MODELOS };
