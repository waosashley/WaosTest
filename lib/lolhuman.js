const BASE = 'https://api.lolhuman.xyz/api';
const TIMEOUT_MS = 60000;

// Llama a un endpoint de LoLHuman y devuelve la imagen. La API puede responder la imagen directa o un JSON con su URL.
async function obtenerImagen(ruta, params = {}) {
  const clave = process.env.LOLHUMAN_KEY;
  if (!clave) throw new Error('falta la variable LOLHUMAN_KEY en el servidor');

  const query = new URLSearchParams({ ...params, apikey: clave });
  const res = await fetch(`${BASE}${ruta}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`API HTTP ${res.status}`);

  const tipo = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (tipo.startsWith('image/')) return Buffer.from(await res.arrayBuffer());

  const json = await res.json().catch(() => null);
  if (typeof json?.result === 'string' && /^https?:\/\//.test(json.result)) {
    const img = await fetch(json.result, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (img.ok) return Buffer.from(await img.arrayBuffer());
  }
  throw new Error(json?.message || 'la API no devolvió una imagen');
}

module.exports = { obtenerImagen };
