const U = require('./utils');

const BASE = 'https://api.stellarwa.xyz';

// Llamadas a la API en el periodo actual (se reinicia cada 24 h tras el reporte)
const USO_FILE = 'stellarwaUsage.json';
const PERIODO_MS = 24 * 60 * 60 * 1000;
const uso = U.loadJSON(USO_FILE, null) || { desde: Date.now(), llamadas: 0 };

function contarLlamada() {
  uso.llamadas++;
  U.saveJSON(USO_FILE, uso);
}
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const TIMEOUT_MS = 90000;
const MAX_TEXTO = 1500;
const MAX_TEXTO_RESPUESTA = 4000;

// El mensaje de error puede llegar como objeto; lo convierte en texto legible
function mensajeDeError(valor) {
  if (typeof valor === 'string') return valor;
  return JSON.stringify(valor);
}

// Llama a un endpoint de Stellarwa. Devuelve { json } si la API responde JSON, o { buffer, mimetype } si responde un archivo.
async function consultar(ruta, params = {}, { method = 'GET', timeoutMs = TIMEOUT_MS } = {}) {
  const clave = process.env.STELLARWA_KEY;
  if (!clave) throw new Error('falta la variable STELLARWA_KEY en el servidor');

  const query = new URLSearchParams({ ...params, key: clave });
  contarLlamada();
  const res = await fetch(`${BASE}${ruta}?${query}`, {
    method,
    headers: { accept: '*/*', 'User-Agent': UA, ...(method === 'POST' && { 'Content-Type': 'application/json' }) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const tipo = (res.headers.get('content-type') || '').split(';')[0].trim();

  if (tipo === 'application/json') {
    const json = await res.json();
    if (!res.ok || json.status === false || json.error) throw new Error(mensajeDeError(json.message || json.error || `API HTTP ${res.status}`));
    return { json };
  }

  if (!res.ok) throw new Error(`API HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) throw new Error('la API devolvió un archivo vacío');

  // A veces la API manda JSON con cabecera de imagen; se detecta por el contenido
  if (buffer[0] === 0x7b) {
    let json = null;
    try { json = JSON.parse(buffer.toString('utf8')); } catch {}
    if (json) {
      if (json.status === false || json.error) throw new Error(mensajeDeError(json.message || json.error));
      return { json };
    }
  }
  return { buffer, mimetype: mimeDeBytes(buffer) || tipo };
}

// Envía un archivo por POST multipart (campo "file"). Devuelve el JSON de la API o lanza error.
async function enviarArchivo(ruta, buffer, { nombre = 'archivo', mimetype = 'application/octet-stream', params = {} } = {}) {
  const clave = process.env.STELLARWA_KEY;
  if (!clave) throw new Error('falta la variable STELLARWA_KEY en el servidor');

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype }), nombre);
  const query = new URLSearchParams({ ...params, key: clave });
  contarLlamada();
  const res = await fetch(`${BASE}${ruta}?${query}`, {
    method: 'POST',
    body: form,
    headers: { accept: 'application/json', 'User-Agent': UA },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => null);
  if (!json || json.status === false || json.error) throw new Error(mensajeDeError(json?.message || json?.error || `API HTTP ${res.status}`));
  return json;
}

// Cada 24 h envía a la dueña principal cuántas llamadas se hicieron en ese periodo
let timerUso = null;
let socketUso = null;
function arrancarReporteDiario(sock) {
  socketUso = sock;
  if (timerUso) return;
  timerUso = setInterval(async () => {
    if (Date.now() - uso.desde < PERIODO_MS || !socketUso) return;
    const { llamadas } = uso;
    uso.desde = Date.now();
    uso.llamadas = 0;
    U.saveJSON(USO_FILE, uso);
    const dueña = U.listarPrincipal()[0];
    if (!dueña) return;
    await socketUso.sendMessage(`${dueña}@s.whatsapp.net`, {
      text: `📊 Llamadas a la API de Stellarwa en las últimas 24 h: *${llamadas}*`,
    }).catch(e => console.error('[STELLARWA-USO]', e.message));
  }, 60 * 1000);
}

// El tipo real sale de los bytes; la cabecera del servidor puede no coincidir (p. ej. dice png y es jpeg).
function mimeDeBytes(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg';
  if (buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buffer.subarray(4, 8).toString() === 'ftyp') return 'video/mp4';
  return null;
}

// Primera URL http(s) que aparezca en la respuesta JSON, sea cual sea su estructura.
function buscarUrl(valor) {
  if (typeof valor === 'string') return /^https?:\/\//.test(valor) ? valor : null;
  const hijos = Array.isArray(valor) ? valor : (valor && typeof valor === 'object' ? Object.values(valor) : []);
  for (const hijo of hijos) {
    const url = buscarUrl(hijo);
    if (url) return url;
  }
  return null;
}

const EXTENSIONES = {
  image: /\.(jpe?g|png|webp|gif)(\?|$)/i,
  video: /\.(mp4|webm|mkv|mov)(\?|$)/i,
  audio: /\.(mp3|m4a|ogg|opus|aac|wav)(\?|$)/i,
};

function contenidoMedia(tipo, origen, mimetype) {
  if (tipo === 'audio') return { audio: origen, mimetype: mimetype || 'audio/mpeg' };
  return { [tipo]: origen };
}

// Envía el resultado: archivo tal cual, media desde la URL que traiga, o el JSON como texto (para revisar la forma de la respuesta).
async function responder(reply, resultado) {
  if (resultado.buffer) {
    const tipo = resultado.mimetype.split('/')[0];
    if (['image', 'video', 'audio'].includes(tipo)) return reply(contenidoMedia(tipo, resultado.buffer, resultado.mimetype));
    return reply({ document: resultado.buffer, mimetype: resultado.mimetype, fileName: 'resultado' });
  }

  const url = buscarUrl(resultado.json);
  const tipo = url && Object.keys(EXTENSIONES).find(t => EXTENSIONES[t].test(url));
  if (tipo) return reply(contenidoMedia(tipo, { url }));
  if (typeof resultado.json.result === 'string') return reply({ text: resultado.json.result.slice(0, MAX_TEXTO_RESPUESTA) });
  return reply({ text: `📄 ${JSON.stringify(resultado.json, null, 2).slice(0, MAX_TEXTO)}` });
}

// Palabras que no se buscan en los comandos de búsqueda de imágenes y videos.
const PALABRAS_PROHIBIDAS = ['porno', 'porn', 'gore', 'hentai', 'desnud', 'nude', 'nsfw', 'sexo', 'sex', 'xxx', 'rule34', 'pedofilia', 'zoofilia', 'necrofilia'];

// Ignora mayúsculas, tildes, espacios, símbolos y leet (p0rn, h3ntai, p o r n)
function esInapropiado(...textos) {
  const texto = textos.filter(Boolean).join(' ');
  const junto = U.squashText(texto);
  // El normalizador reduce "xxx" a "x"; esta regla debe exigir las tres letras.
  return PALABRAS_PROHIBIDAS.some(w => w === 'xxx'
    ? /x[^\p{L}\p{N}]*x[^\p{L}\p{N}]*x/u.test(U.normalizeText(texto))
    : junto.includes(U.squashText(w)));
}

// Respuesta de IA con instrucciones propias: "prompt" define el comportamiento y "texto" es la entrada. Va por POST para no tener el límite de la URL.
async function gptPrompt(prompt, texto) {
  const clave = process.env.STELLARWA_KEY;
  if (!clave) throw new Error('falta la variable STELLARWA_KEY en el servidor');

  contarLlamada();
  const res = await fetch(`${BASE}/ai/gptprompt?key=${encodeURIComponent(clave)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ text: texto, prompt }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => null);
  if (!json || json.status === false || json.error) throw new Error(mensajeDeError(json?.message || json?.error || `API HTTP ${res.status}`));
  if (typeof json.result !== 'string' || !json.result.trim()) throw new Error('la API no devolvió respuesta');
  return json.result;
}

module.exports = { consultar, enviarArchivo, arrancarReporteDiario, gptPrompt, responder, buscarUrl, PALABRAS_PROHIBIDAS, esInapropiado };
