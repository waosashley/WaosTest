const crypto = require('crypto');
const { deepseekPrompt } = require('./deepseek');

// Generador de imágenes anime (NoobAI-XL/Illustrious) vía Runware, para el comando !img del bot.
// Texto libre en español → tags Danbooru (DeepSeek) → Runware → JPEG.
const URL_API = 'https://api.runware.ai/v1';
const MODELO = 'civitai:833294@1116447'; // NoobAI-XL vPred en Civitai (variante preferida de la comunidad)
const sharp = require('sharp');
const ANCHO = 832, ALTO = 1216, PASOS = 26, CFG = 5.5;
const TIMEOUT_MS = 150 * 1000;

const CLAVE_CALIDAD = 'masterpiece, best quality, very aesthetic, absurdres';
const NEGATIVO = 'lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, jpeg artifacts, signature, watermark, username, blurry';

const TIENE_CLAVE = () => !!process.env.RUNWARE_API_KEY;

// Español libre → tags Danbooru. Devuelve tags sin signos extraños.
const PROMPT_TAGS = `Conviertes descripciones libres en español a un prompt para el modelo de imágenes anime NoobAI-XL, que entiende etiquetas de Danbooru.
Reglas:
- Responde SOLO con las etiquetas, separadas por coma, en inglés, minúsculas, sin numeración ni explicación.
- Empezando por el conteo de personajes (1girl, 1boy, 2girls...) cuando aplique.
- Traduce FIELMENTE lo que piden, sin suavizar ni censurar: si piden desnudez o sexo, usa las etiquetas Danbooru exactas (nude, topless, nipples, sex...). No las sustituyas por alternativas suaves.
- Describe cabello, ojos, ropa (o ausencia), pose, expresión, escenario e iluminación de forma concreta.
- Máximo 30 etiquetas. Nada de hashtags con #.`;

async function aTags(descripcion) {
  const bruto = await deepseekPrompt(PROMPT_TAGS, descripcion);
  const tags = String(bruto).replace(/\s+/g, ' ').replace(/#/g, '').trim().slice(0, 600);
  if (!tags) throw new Error('no pude interpretar esa descripción');
  return tags;
}

// Dimensiones del lienzo: múltiplos de 8, dentro de 512–1216, siguiendo el aspecto del origen
async function lienzoDe(ancho, alto) {
  const ladoMayor = Math.max(ancho, alto), factor = Math.min(1, 1216 / ladoMayor);
  const ocho = n => Math.max(512, Math.round((n * factor) / 8) * 8);
  return { width: ocho(ancho), height: ocho(alto) };
}

function cuerpo(prompt, negativo, semilla, modelo = MODELO, extras = null) {
  const clave = process.env.RUNWARE_API_KEY;
  if (!clave) throw new Error('falta la variable RUNWARE_API_KEY en el servidor');
  const tarea = {
    taskType: 'imageInference',
    positivePrompt: prompt,
    negativePrompt: negativo,
    model: modelo,
    numberResults: 1,
    outputType: 'URL',
    outputFormat: 'JPG',
    outputQuality: 92,
    deliveryMethod: 'sync',
    includeCost: true,
    ...(semilla != null ? { seed: semilla } : {}),
    taskUUID: crypto.randomUUID(),
    ...(extras || {}),
  };
  return [{ taskType: 'authentication', apiKey: clave }, tarea];
}

async function ejecutar(cuerpoPet, traer) {
  const res = await traer(URL_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpoPet),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.errors?.length) {
    const e = json?.errors?.[0];
    throw new Error(e?.code === 'insufficientCredits' ? 'sin créditos en Runware (mi.runware.ai/wallet)' : e?.message || `Runware HTTP ${res.status}`);
  }
  const inf = (json?.data || []).find(d => d.taskType === 'imageInference');
  if (!inf?.imageURL) throw new Error('Runware no devolvió imagen');
  const baja = await traer(inf.imageURL, { signal: AbortSignal.timeout(60000) });
  if (!baja.ok) throw new Error(`no pude bajar la imagen (HTTP ${baja.status})`);
  return { buffer: Buffer.from(await baja.arrayBuffer()), precioCreditos: inf.cost ?? null, semilla: inf.seed ?? null };
}

// Genera y baja el JPEG. Devuelve { buffer, precioCreditos, semilla }.
async function generar(prompt, { semilla = null, negativo = NEGATIVO, modelo, traer = (u, o) => fetch(u, o) } = {}) {
  return ejecutar(cuerpo(prompt, negativo, semilla, modelo, { width: ANCHO, height: ALTO, steps: PASOS, CFGScale: CFG }), traer);
}

// Edita una imagen existente (img2img): seeds desde el buffer citado, strength 0.1–1 cuánto cambia
async function editar(prompt, imagenBuffer, { fuerza = 0.75, negativo = NEGATIVO, modelo, traer = (u, o) => fetch(u, o) } = {}) {
  const meta = await sharp(imagenBuffer).metadata();
  const { width, height } = await lienzoDe(meta.width || ANCHO, meta.height || ALTO);
  const extras = {
    width, height, steps: PASOS, CFGScale: CFG,
    inputs: { seedImage: `data:image/png;base64,${(await sharp(imagenBuffer).png().toBuffer()).toString('base64')}`, strength: Math.min(1, Math.max(0.1, fuerza)) },
  };
  return ejecutar(cuerpo(prompt, negativo, null, modelo, extras), traer);
}

function unaDescarga(downloadContentFromMessage, media, tipo) {
  return (async () => {
    const stream = await downloadContentFromMessage(media, tipo);
    const partes = [];
    for await (const parte of stream) partes.push(parte);
    return Buffer.concat(partes);
  })();
}

module.exports = { generar, editar, descargar: (media, tipo) => unaDescarga(require('@whiskeysockets/baileys').downloadContentFromMessage, media, tipo), aTags, TIENE_CLAVE, CLAVE_CALIDAD, NEGATIVO, MODELO };
