const { createWriteStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const path = require('node:path');
const U = require('./utils');
const { identidades } = require('./scustom-perfiles');
const { consultar } = require('./stellarwa');
const { abrirHttp, limitarFlujo } = require('./http-publico');
const { bajarAudioYouTube, MAX_BYTES_AUDIO } = require('./youtube');

// Lo común a !playcall y !playcallweb: a quién se puede llamar, una sola llamada a la vez y la descarga de canciones.
const ARCHIVO = 'playcall.json';
const ESPERA_MS = 5 * 60_000; // entre llamadas a una misma persona
const MAX_SEGUNDOS = 900;
const estado = { noLlamar: [], ...U.loadJSON(ARCHIVO, {}) }; // números y LID de quien no quiere llamadas
const ultimas = new Map(); // número -> cuándo se le llamó
let actual = null; // { control, personas }

const claves = async (sock, ...jids) => [...new Set((await identidades(jids.filter(Boolean), sock)).map(j => U.userNum(j)))];

async function permitir(sock, jids, si) {
  const suyas = await claves(sock, ...jids);
  estado.noLlamar = estado.noLlamar.filter(c => !suyas.includes(c));
  if (!si) estado.noLlamar.push(...suyas);
  U.saveJSON(ARCHIVO, { noLlamar: estado.noLlamar });
}

// Reserva la única llamada posible, o null si ya hay una. Siempre hay que soltarla.
const ocupar = () => (actual ? null : (actual = { control: new AbortController(), personas: [] }));
const soltar = reserva => { if (actual === reserva) actual = null; };

// ¿Se le puede llamar? → null, o { no: 'bot' | 'off' | 'espera', minutos }
async function revisar(reserva, sock, ...jids) {
  const suyas = reserva.personas = await claves(sock, ...jids);
  const delBot = [sock.user?.id, sock.user?.lid].filter(Boolean).map(j => U.userNum(j));
  if (suyas.some(c => delBot.includes(c))) return { no: 'bot' };
  if (suyas.some(c => estado.noLlamar.includes(c))) return { no: 'off' };
  const falta = Math.max(...suyas.map(c => (ultimas.get(c) || 0) + ESPERA_MS)) - Date.now();
  return falta > 0 ? { no: 'espera', minutos: Math.ceil(falta / 60_000) } : null;
}
const anotar = reserva => { for (const c of reserva.personas) ultimas.set(c, Date.now()); };
// Una llamada que falló no molestó a nadie: se puede repetir ya
const olvidar = reserva => { for (const c of reserva.personas) ultimas.delete(c); };

// entrada: lo que devuelve entradaYouTube; texto: lo que se buscó. → { audio: ruta, titulo }
async function descargar(entrada, texto, dir) {
  try {
    const { json } = await consultar('/dl/youtubeplay', { ...(entrada.startsWith('https://') ? { url: entrada } : { query: texto }), type: 'mp3' }, { timeoutMs: 15_000 });
    const pista = json?.result;
    if (!pista?.dl || /\.mp4$/i.test(pista.fileName || '')) throw new Error('sin audio');
    const audio = path.join(dir, 'api.mp3');
    const signal = AbortSignal.timeout(60_000);
    const { res } = await abrirHttp(pista.dl, { headers: {}, signal });
    if (res.statusCode !== 200) { res.destroy(); throw new Error(`HTTP ${res.statusCode}`); }
    await pipeline(res, limitarFlujo(MAX_BYTES_AUDIO).flujo, createWriteStream(audio), { signal });
    return { audio, titulo: String(pista.title || texto).slice(0, 100) };
  } catch (e) {
    console.error('[PLAYCALL] Stellarwa:', e.message);
    return bajarAudioYouTube(entrada, dir, { etiqueta: 'PLAYCALL', maxSegundos: MAX_SEGUNDOS });
  }
}

module.exports = { claves, permitir, ocupar, soltar, revisar, anotar, olvidar, descargar, enCurso: () => actual, MAX_SEGUNDOS };
