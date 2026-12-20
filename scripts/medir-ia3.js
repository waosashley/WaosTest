// Mide cuánto tarda el servidor local de !ia3 con distintos tamaños de historial.
// Uso en el VPS: node scripts/medir-ia3.js   (opcional: IA3_URL=http://127.0.0.1:8080/v1/chat/completions)
const URL_IA = process.env.IA3_URL || 'http://127.0.0.1:8080/v1/chat/completions';
const TAMANOS = [500, 2000, 6000, 10000, 20000];
const BASE = 'Mensaje de prueba del grupo con datos, nombres y fechas para simular historial real. ';

function historial(caracteres) {
  return BASE.repeat(Math.ceil(caracteres / BASE.length)).slice(0, caracteres);
}

async function medir(caracteres) {
  const inicio = Date.now();
  try {
    const res = await fetch(URL_IA, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: 'Eres la IA de un grupo de WhatsApp. Responde breve.' },
          { role: 'user', content: `${historial(caracteres)}\n\n¿De qué trata el grupo? Responde en una frase.` },
        ],
        max_tokens: 128,
        temperature: 0.7,
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: AbortSignal.timeout(300 * 1000),
    });
    const json = await res.json().catch(() => null);
    const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
    if (!res.ok) return { caracteres, segundos, error: json?.error?.message || `HTTP ${res.status}` };
    return {
      caracteres,
      segundos,
      tokens_entrada: json.usage?.prompt_tokens,
      tokens_salida: json.usage?.completion_tokens,
    };
  } catch (e) {
    return { caracteres, segundos: ((Date.now() - inicio) / 1000).toFixed(1), error: e.message };
  }
}

(async () => {
  const resultados = [];
  for (const n of TAMANOS) {
    console.log(`Midiendo ${n} caracteres...`);
    resultados.push(await medir(n));
  }
  console.table(resultados);
})();
