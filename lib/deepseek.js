const BASE = 'https://api.deepseek.com';
const MODELO = 'deepseek-flash';
const TIMEOUT_MS = 90000;

// Respuesta de IA con instrucciones propias, igual que gptPrompt de stellarwa. El razonamiento va desactivado para controlar el costo.
// imagen: JPEG opcional que se manda junto al texto; deepseek-flash puede verla.
async function deepseekPrompt(prompt, texto, imagen) {
  const clave = process.env.DEEPSEEK_API_KEY;
  if (!clave) throw new Error('falta la variable DEEPSEEK_API_KEY en el servidor');

  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${clave}` },
    body: JSON.stringify({
      model: MODELO,
      messages: [
        { role: 'system', content: prompt },
        {
          role: 'user',
          content: imagen ? [
            { type: 'text', text: texto },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${imagen.toString('base64')}` } },
          ] : texto,
        },
      ],
      thinking: { type: 'disabled' },
      stream: false,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message || `API HTTP ${res.status}`);
  const resultado = json?.choices?.[0]?.message?.content;
  if (typeof resultado !== 'string' || !resultado.trim()) throw new Error('DeepSeek no devolvió respuesta');
  return resultado;
}

module.exports = { deepseekPrompt };
