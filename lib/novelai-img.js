const AdmZip = require('adm-zip');

// NovelAI V4.5 Full: el motor de dibujo anime más potente con contenido adulto completo.
// API oficial (image.novelai.net) con el Persistent API Token de la cuenta Opus.
// Generación estándar incluida en el plan; la edición (img2img) gasta Anlas del saldo mensual.
const URL_IMG = 'https://image.novelai.net/ai/generate-image';
const MODELO = 'nai-diffusion-4-5-full';
const ANCHO = 832, ALTO = 1216, PASOS = 23, ESCALA = 5, SAMPLER = 'k_euler_ancestral';
const NEGATIVO = 'lowres, bad anatomy, bad hands, worst quality, low quality, jpeg artifacts, signature, watermark, blurry';
const NEGATIVO_ADULTO = NEGATIVO + ', 1boy, male, child, children, kid, kids, loli, shota, toddler, small body, childlike face, preteen, little girl, flat chest';
const TIMEOUT_MS = 150 * 1000;

const TIENE_CLAVE = () => !!process.env.NOVELAI_TOKEN;
const cabecera = () => ({ Authorization: `Bearer ${process.env.NOVELAI_TOKEN}`, 'content-type': 'application/json', accept: 'application/x-zip;charset=utf-8' });

function cuerpoV4(prompt, negativo = NEGATIVO, extras = {}) {
  return {
    input: prompt,
    model: MODELO,
    action: extras.action || 'generate',
    parameters: {
      width: ANCHO, height: ALTO, scale: ESCALA, sampler: SAMPLER, steps: PASOS,
      n_samples: 1, ucPreset: 0, params_version: 3,
      negative_prompt: negativo,
      v4_prompt: { caption: { base_caption: prompt, char_captions: [] }, use_coords: false, use_order: true },
      v4_negative_prompt: { caption: { base_caption: negativo, char_captions: [] }, use_coords: false, use_order: true },
      ...(extras.params || {}),
    },
  };
}

// La respuesta viene como ZIP con image_0.png dentro
function deszip(zipBuffer) {
  const zip = new AdmZip(zipBuffer);
  const entrada = zip.getEntries().find(e => /\.png$/i.test(e.entryName));
  if (!entrada) throw new Error('NovelAI no devolvió PNG');
  return Buffer.from(entrada.getData());
}

async function lanzar(cuerpo, traer = (u, o) => fetch(u, o)) {
  const res = await traer(URL_IMG, { method: 'POST', headers: cabecera(), body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(TIMEOUT_MS) });
  const crudo = Buffer.from(await res.arrayBuffer());
  if (!res.ok) {
    let mensaje = '';
    try { mensaje = JSON.parse(crudo.toString('utf8')).message || ''; } catch { mensaje = crudo.toString('utf8').slice(0, 100); }
    throw new Error(/captcha|trial/i.test(mensaje) ? 'NovelAI: suscripción inactiva' : mensaje || `NovelAI HTTP ${res.status}`);
  }
  return deszip(crudo);
}

// prompt = tags Danbooru (los entrega DeepSeek). Devuelve { buffer(png), semilla }
async function generar(prompt, { semilla = null, negativo, referencias = [], traer } = {}) {
  // Con referencias (álbum del personaje): generación libre guiada — la mejor fidelidad de identidad
  const base = cuerpoV4(prompt, negativo, { params: semilla != null ? { seed: semilla } : {} });
  if (referencias.length) {
    base.parameters.reference_image_list = referencias.slice(0, 4).map((b, i) => ({
      image: Buffer.from(b).toString('base64'),
      information_extracted: 0.6, // la primera pesa más si acaso se repite
      ...(i > 0 ? {} : {}),
    }));
  }
  const buffer = await lanzar(base, traer);
  return { buffer, precioCreditos: null, motor: 'novelai' };
}

// Edición img2img: fuerza 0.1–1 cuánto cambia. Gasta Anlas del saldo mensual de la cuenta.
async function editar(prompt, imagenBuffer, { fuerza = 0.75, negativo, traer } = {}) {
  const imagen = imagenBuffer.toString('base64'); // base64 crudo, sin prefijo data:
  const buffer = await lanzar(cuerpoV4(prompt, negativo, {
    action: 'img2img',
    params: { image: imagen, strength: Math.min(0.99, Math.max(0.05, fuerza)) },
  }), traer);
  return { buffer, precioCreditos: null, motor: 'novelai' };
}

module.exports = { generar, editar, TIENE_CLAVE, NEGATIVO, MODELO };
