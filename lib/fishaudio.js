// Texto a voz con Fish Audio (https://docs.fish.audio). Necesita la variable FISH_API_KEY.
const path = require('path');
const { DATA_DIR, leerJSON, guardarJSON } = require('./datos');
const U = require('./utils');

const URL_ASR = 'https://api.fish.audio/v1/asr';
const URL_TTS = 'https://api.fish.audio/v1/tts';
// Ojo: un nombre de modelo mal escrito NO da error, se cobra como s3-pro.
const MODELOS = { free: 's3-pro-free', paid: 's3-pro' };
// auto: gratis y, si llega a su tope, de pago durante una hora; luego vuelve a probar el gratis.
const MODOS = ['free', 'auto', 'paid'];
const PAUSA_MS = 60 * 60 * 1000;
const AVISO_MS = 24 * 60 * 60 * 1000;
const ARCHIVO = path.join(DATA_DIR, 'fishaudio.json');
// Suele tardar 1 o 2 segundos, pero a veces una petición se queda colgada: mejor cortarla pronto y repetirla.
const esperaPara = texto => Math.min(90000, 15000 + texto.length * 40);
const ERRORES = {
  401: 'la clave FISH_API_KEY no es válida',
  402: 'la cuenta de Fish Audio no tiene saldo',
  429: 'Fish Audio está ocupado, prueba en un momento',
};

// Ante cualquier duda, gratis.
const modoActual = () => { const { modo } = leerJSON(ARCHIVO, {}); return MODOS.includes(modo) ? modo : 'free'; };
const cambiarModo = modo => guardarJSON(ARCHIVO, { modo });
const hayClave = () => !!process.env.FISH_API_KEY;

let gratisDesde = 0, ultimoAviso = -Infinity;
let obtenerSock = () => null;
const preparar = obtener => { obtenerSock = obtener; };

// Por privado y como mucho una vez al día; en el grupo no se dice nada. fallo: por qué tampoco funcionó el de pago
async function avisarDuena(fallo) {
  const sock = obtenerSock();
  if (!sock || Date.now() - ultimoAviso < AVISO_MS) return;
  ultimoAviso = Date.now();
  const text = U.aPrefijo(`🐟 El modelo gratis de Fish Audio llegó a su límite. ${fallo
    ? `Intenté pasar al *de pago*, pero no funcionó: ${fallo}.`
    : 'Las voces están usando el *de pago* (gasta tu saldo).'}\nCada hora vuelvo a probar el gratis.\n\nPara no gastar nunca: *!fishaudio free*`);
  // principal.json guarda el teléfono y el LID; solo se le escribe al que es un teléfono
  for (const num of U.listarPrincipal()) {
    const [r] = await sock.onWhatsApp(num).catch(() => null) || [];
    if (r?.exists) return sock.sendMessage(r.jid, { text });
  }
  console.error('[FISHAUDIO] no encontré el número de la dueña para avisarle');
}

// Devuelve el audio en WAV, con el modelo elegido en !fishaudio.
async function fishTTS(texto, { voz, pausa = 1000 }) {
  if (!hayClave()) throw new Error('falta la variable FISH_API_KEY en el servidor');
  const modo = modoActual();
  if (modo !== 'auto') return pedir(texto, voz, modo, pausa);
  if (Date.now() >= gratisDesde) {
    try { return await pedir(texto, voz, 'free', pausa); }
    catch (e) {
      if (!e.tope) throw e;
      console.error('[FISHAUDIO] tope del modelo gratis, paso al de pago:', e.message);
      gratisDesde = Date.now() + PAUSA_MS;
    }
  }
  const avisar = fallo => { avisarDuena(fallo).catch(e => console.error('[FISHAUDIO] aviso:', e.message)); };
  try {
    const audio = await pedir(texto, voz, 'paid', pausa);
    avisar();
    return audio;
  } catch (e) {
    avisar(e.message);
    throw e;
  }
}

// Si falla por algo pasajero, lo intenta una vez más con el mismo modelo.
async function pedir(texto, voz, modo, pausa) {
  try {
    return await pedirUnaVez(texto, voz, modo);
  } catch (e) {
    if (e.definitivo) throw e;
    console.error('[FISHAUDIO] reintento:', e.message);
  }
  await new Promise(r => setTimeout(r, pausa));
  try {
    return await pedirUnaVez(texto, voz, modo);
  } catch (e) {
    throw e.name === 'TimeoutError' ? new Error('Fish Audio tardó demasiado en responder') : e;
  }
}

async function pedirUnaVez(texto, voz, modo) {
  const res = await fetch(URL_TTS, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.FISH_API_KEY}`, model: MODELOS[modo] },
    body: JSON.stringify({ text: texto, reference_id: voz, format: 'wav', language: 'es-MX' }),
    signal: AbortSignal.timeout(esperaPara(texto)),
  });
  if (!res.ok) {
    const detalle = await res.json().catch(() => null);
    const error = new Error(ERRORES[res.status] || `Fish Audio: ${String(detalle?.message || `HTTP ${res.status}`).slice(0, 200)}`);
    // Tener demasiados audios a la vez no es el tope: ese límite es el mismo en los dos modelos y dura un momento
    error.tope = [402, 429].includes(res.status) && res.headers.get('x-fish-error-code') !== 'concurrency_exceeded';
    error.definitivo = error.tope || (res.status < 500 && res.status !== 429);
    throw error;
  }
  const audio = Buffer.from(await res.arrayBuffer());
  if (!audio.length) throw new Error('Fish Audio no devolvió audio');
  return audio;
}

// Audio -> palabras con sus segundos. Siempre gasta saldo (no hay modelo gratis), por hora de audio.
// Ojo: sin la cabecera del modelo se usa uno viejo y más caro.
async function fishASR(audio, { idioma } = {}) {
  if (!hayClave()) throw new Error('falta la variable FISH_API_KEY en el servidor');
  const form = new FormData();
  form.append('audio', new Blob([audio], { type: 'audio/mpeg' }), 'audio.mp3');
  for (const [c, v] of Object.entries({ ignore_timestamps: 'false', tag_audio_events: 'false', diarize: 'false', verbatim: 'false', ...(idioma && { language: idioma }) })) form.append(c, v);
  const res = await fetch(URL_ASR, { method: 'POST', headers: { authorization: `Bearer ${process.env.FISH_API_KEY}`, model: 'transcribe-2-pro' }, body: form, signal: AbortSignal.timeout(180000) });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(ERRORES[res.status] || `Fish Audio: ${String(j?.message || `HTTP ${res.status}`).slice(0, 200)}`);
  return { texto: String(j?.text || ''), palabras: (Array.isArray(j?.segments) ? j.segments : []).filter(s => typeof s?.text === 'string' && s.text.trim() && Number.isFinite(s.start) && Number.isFinite(s.end)).map(s => ({ w: s.text.trim(), a: s.start, b: Math.max(s.start, s.end) })) };
}

module.exports = { fishASR, fishTTS, hayClave, modoActual, cambiarModo, preparar, MODOS, MODELOS };
