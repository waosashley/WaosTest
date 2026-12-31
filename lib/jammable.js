// Cambia la voz de un audio con Jammable (https://www.jammable.com/docs). Cobra por minuto de audio.
const path = require('path');
const { levenshtein } = require('./utils');
const { DATA_DIR, leerJSON, guardarJSON } = require('./datos');

const BASE = 'https://www.jammable.com/api/v1';
const ARCHIVO = path.join(DATA_DIR, 'jammable.json'); // guarda la clave: solo lo lee quien ejecuta el bot
const ESPERA_MS = 10 * 60 * 1000;
const MAX_SALIDA = 60 * 1024 * 1024;
const ERRORES = {
  401: 'la clave de Jammable no es válida',
  402: 'la cuenta de Jammable no tiene saldo',
  429: 'Jammable está ocupado, prueba en un momento',
};
const opciones = { pausaMs: 4000 };

class ErrorJam extends Error {} // su mensaje se le enseña a quien usa el comando

const clave = () => process.env.JAMMABLE_API_KEY || leerJSON(ARCHIVO, {}).clave || '';
const guardarClave = k => guardarJSON(ARCHIVO, { clave: k });

async function pedir(ruta, cuerpo, k = clave()) {
  let res;
  try {
    res = await fetch(BASE + ruta, {
      method: cuerpo ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${k}`, ...(cuerpo && { 'content-type': 'application/json' }) },
      body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000),
    });
  } catch { throw new ErrorJam('Jammable no responde'); }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    const e = new ErrorJam(ERRORES[res.status] || `Jammable: ${String(json?.error?.message || `HTTP ${res.status}`).slice(0, 200)}`);
    e.status = res.status;
    throw e;
  }
  return json;
}

const saldo = async k => Number((await pedir('/credits', null, k)).data?.balance) || 0;
const plano = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Las más usadas primero
const buscar = async (texto, limite = 10) => {
  try { return (await pedir(`/models?${new URLSearchParams({ search: texto, sort: 'popular', limit: limite })}`)).data || []; }
  catch (e) {
    if (e.status >= 500) throw new ErrorJam(`el buscador de voces de Jammable está fallando. Mientras tanto puedes usar: ${nombresFijos()}`);
    throw e;
  }
};

// Personajes con voz fija: nombre en !jam -> código de la voz (lo que va tras "voice=" en su enlace)
const FIJAS = new Map([
  ['saori', 'sayori-p-club-latino-XCmJN'],
  ['calamardo', 'custom-squidward-v21'],
  ['squidward', 'custom-squidward-v21'],
  ['bob esponja', 'custom-spongebob-1000'],
  ['bob', 'custom-spongebob-1000'],
  ['spongebob', 'custom-spongebob-1000'],
  ['goku', 'goku'],
  ['gru', 'gru-latino-HXQkx'],
  ['fernanfloo', 'custom-fernanfloo-v1'],
  ['fernan', 'custom-fernanfloo-v1'],
  ['mrbeast', 'mrbeast-voice-ai-QaLaB'],
  ['mr beast', 'mrbeast-voice-ai-QaLaB'],
  ['ladybug', 'ladybugmarinette-dupain-cheng-latino-yMuxj'], // la del doblaje latino (Jessica Ángeles)
  ['ladybug latino', 'ladybugmarinette-dupain-cheng-latino-yMuxj'],
  ['marinette', 'ladybugmarinette-dupain-cheng-latino-yMuxj'],
  ['miraculous', 'ladybugmarinette-dupain-cheng-latino-yMuxj'],
  ['teto', 'custom-ai-kasane-teto-model'], // Kasane Teto (UTAU), la más usada
  ['kasane teto', 'custom-ai-kasane-teto-model'],
  // Entrenadas por nosotros y privadas: solo funcionan con la clave de nuestra cuenta
  ['luis miguela', 'luis-miguela-p-club-tum2u'],
  ['luismiguela', 'luis-miguela-p-club-tum2u'],
  ['monica', 'monica-p-club-jIVQH'], // no es Monika
  ['vanny', 'vanny-p-club-nQDTP'], // no es la de FNAF
  ['vladimita', 'vladimita-p-club-LU7Yd'],
  ['natasha', 'natasha-p-club-PVnEa'],
  ['yasuri', 'yasuri-p-club-UQPmq'],
  ['misi', 'misi-p-club-Wleq8'],
  ['pena', 'pe-na-p-club-WWaGh'],
  ['pe na', 'pe-na-p-club-WWaGh'],
  ['papitas', 'papitas-p-club-FRZp8'],
  ['adefesia', 'adefesia-p-club-iGN3b'],
  ['cappie', 'cappie-miside-Lcife'], // la de MiSide, con la misma voz que !cappie
]);

// Las demás fijas son de mujer
const HOMBRES = new Set(['custom-squidward-v21', 'custom-spongebob-1000', 'goku', 'gru-latino-HXQkx', 'custom-fernanfloo-v1', 'mrbeast-voice-ai-QaLaB']);
// Semitonos para que la canción de una mujer o un hombre le quede a esa voz: una octava justa, así no desafina con la música.
// undefined: ya le queda. null: no sabemos si la voz es de hombre o de mujer.
function octava(voz, canta) {
  const codigo = voz.fija || voz.url_param || voz.codigo;
  if (![...FIJAS.values()].includes(codigo)) return null;
  const suya = HOMBRES.has(codigo) ? 'hombre' : 'mujer';
  return suya === canta ? undefined : suya === 'hombre' ? -12 : 12;
}

// Perdona hasta dos letras mal en los nombres largos; en los cortos no, porque "sayori" y "saori" son personajes distintos
const parecida = t => (t === 'luis miguel' ? null : [...FIJAS.keys()].find(n => n.length >= 8 && levenshtein(n, t) <= 2)); // Luis Miguel es el cantante

// Un nombre por voz
const fijas = () => [...FIJAS].filter(([, c], i, l) => l.findIndex(x => x[1] === c) === i).map(([nombre, codigo]) => ({ nombre, pclub: codigo.includes('-p-club-') }));
const nombresFijos = () => fijas().map(v => v.nombre).join(', ');

const porCodigo = async codigo => (await pedir(`/models/${encodeURIComponent(codigo)}`).catch(e => { if (e.status === 404) return null; throw e; }))?.data || null;

// La que se llama justo así (o tiene ese código) y, si no, la más usada
async function elegirVoz(texto) {
  const t = plano(texto);
  const fija = FIJAS.get(t) || FIJAS.get(parecida(t));
  if (fija) {
    const v = await porCodigo(fija);
    if (!v) throw new ErrorJam(`la voz de ${texto} ya no está en Jammable`);
    return { ...v, fija };
  }
  const voces = await buscar(texto, 20);
  const exacta = voces.find(v => v.url_param === texto.toLowerCase()) || voces.find(v => plano(v.name) === t);
  if (exacta || !/^[\w-]+$/.test(texto)) return exacta || voces[0] || null;
  // Los códigos que da !jam voces no siempre salen al buscar por nombre
  if (texto.includes('-') || !voces.length) {
    const v = await porCodigo(texto);
    if (v) return v;
  }
  return voces[0] || null;
}

// mp3: Buffer. Devuelve el audio (mp3) con la voz cambiada.
async function convertir(mp3, voz, { tono } = {}) {
  const { data: subida } = await pedir('/uploads', { content_type: 'audio/mpeg', filename: 'audio.mp3', size_bytes: mp3.length });
  const puesta = await fetch(subida.upload_url, { method: 'PUT', headers: subida.headers || { 'Content-Type': 'audio/mpeg' }, body: mp3, signal: AbortSignal.timeout(120000) }).catch(() => null);
  if (!puesta?.ok) throw new ErrorJam('no pude subir el audio a Jammable');
  // Sin tono, Jammable sube solo la octava cuando el audio es muy grave para esa voz
  const { data: trabajo } = await pedir('/covers', { voice_model_id: voz.id, audio_url: subida.audio_url, ...(tono != null && { pitch_semitones: tono }) });
  const fin = Date.now() + ESPERA_MS;
  let fallos = 0;
  while (Date.now() < fin) {
    await new Promise(r => setTimeout(r, opciones.pausaMs));
    let c;
    try { c = (await pedir(`/covers/${encodeURIComponent(trabajo.id)}`)).data; fallos = 0; }
    catch (e) { if (++fallos >= 5) throw e; continue; } // el trabajo sigue aunque una consulta falle
    if (c.status === 'failed') throw new ErrorJam('Jammable no pudo convertir ese audio. No se cobra');
    if (c.status !== 'completed') continue;
    const res = await fetch(c.output_urls?.audio, { signal: AbortSignal.timeout(120000) }).catch(() => null);
    if (!res?.ok || Number(res.headers.get('content-length')) > MAX_SALIDA) throw new ErrorJam('no pude descargar el resultado de Jammable');
    return Buffer.from(await res.arrayBuffer());
  }
  throw new ErrorJam('Jammable tardó demasiado');
}

module.exports = { fijas, octava, ErrorJam, clave, guardarClave, saldo, buscar, elegirVoz, convertir, opciones, FIJAS };
