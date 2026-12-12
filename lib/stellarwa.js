const BASE = 'https://api.stellarwa.xyz';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const TIMEOUT_MS = 90000;

// Llama a un endpoint de Stellarwa. Devuelve JSON, o un Buffer si binario = true.
async function consultar(ruta, params = {}, { binario = false } = {}) {
  const clave = process.env.STELLARWA_KEY;
  if (!clave) throw new Error('falta la variable STELLARWA_KEY en el servidor');

  const query = new URLSearchParams({ ...params, key: clave });
  const res = await fetch(`${BASE}${ruta}?${query}`, {
    headers: { accept: binario ? 'image/*' : 'application/json', 'User-Agent': UA },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    let detalle = '';
    try { detalle = (await res.json()).message || ''; } catch {}
    throw new Error(detalle || `API HTTP ${res.status}`);
  }

  if (binario) {
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0) throw new Error('la API devolvió un archivo vacío');
    return buffer;
  }
  return res.json();
}

module.exports = { consultar };
