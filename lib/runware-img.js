const crypto = require('crypto');
const { deepseekPrompt } = require('./deepseek');

// Generador de imágenes anime (NoobAI-XL/Illustrious) vía Runware, para el comando !img del bot.
// Texto libre en español → tags Danbooru (DeepSeek) → Runware → JPEG.
const URL_API = 'https://api.runware.ai/v1';
const MODELO = 'civitai:833294@1116447'; // NoobAI-XL vPred en Civitai (variante preferida de la comunidad)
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
- Describe cabello, ojos, ropa, pose, expresión, escenario y clima/iluminación de forma concreta.
- Si lo que piden no es apto para un grupo familiar, mantenlo sugerente y táctil, nunca explícito: usa etiquetas suaves (embarrassed, cleavage, lingerie...) y evita etiquetas sexuales explícitas.
- Máximo 30 etiquetas. Nada de hashtags con #.`;

async function aTags(descripcion) {
  const bruto = await deepseekPrompt(PROMPT_TAGS, descripcion);
  const tags = String(bruto).replace(/\s+/g, ' ').replace(/#/g, '').trim().slice(0, 600);
  if (!tags) throw new Error('no pude interpretar esa descripción');
  return tags;
}

function cuerpo(prompt, negativo, semilla, modelo = MODELO) {
  const clave = process.env.RUNWARE_API_KEY;
  if (!clave) throw new Error('falta la variable RUNWARE_API_KEY en el servidor');
  return [
    { taskType: 'authentication', apiKey: clave },
    {
      taskType: 'imageInference',
      positivePrompt: prompt,
      negativePrompt: negativo,
      model: modelo,
      width: ANCHO,
      height: ALTO,
      steps: PASOS,
      CFGScale: CFG,
      numberResults: 1,
      outputType: 'URL',
      outputFormat: 'JPG',
      outputQuality: 92,
      deliveryMethod: 'sync',
      includeCost: true,
      ...(semilla != null ? { seed: semilla } : {}),
      taskUUID: crypto.randomUUID(),
    },
  ];
}

// Genera y baja el JPEG. Devuelve { buffer, precioCreditos, semilla }.
async function generar(prompt, { semilla = null, negativo = NEGATIVO, modelo, traer = (u, o) => fetch(u, o) } = {}) {
  const res = await traer(URL_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo(prompt, negativo, semilla, modelo)),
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
  return { buffer: Buffer.from(await baja.arrayBuffer()), precioCreditos: inf.cost ?? null, semilla: inf.seed ?? semilla };
}

module.exports = { generar, aTags, TIENE_CLAVE, CLAVE_CALIDAD, NEGATIVO, MODELO };
