// Mide cuánto tarda el servidor local de !ia3.
// Uso en el VPS:
//   node scripts/medir-ia3.js                 -> historiales sintéticos de 500 a 20 000 caracteres
//   node scripts/medir-ia3.js <groupJid@g.us> -> resumen y mensajes reales del grupo (límite de !ia3)
// Opcional: IA3_URL=http://127.0.0.1:8080/v1/chat/completions
const Historial = require('../lib/historial');

const URL_IA = process.env.IA3_URL || 'http://127.0.0.1:8080/v1/chat/completions';
const MAX_HISTORIAL = 40000;
const TAMANOS = [500, 2000, 6000, 10000, 20000];
const BASE = 'Mensaje de prueba del grupo con datos, nombres y fechas para simular historial real. ';

function historial(caracteres) {
  return BASE.repeat(Math.ceil(caracteres / BASE.length)).slice(0, caracteres);
}

async function pedir(etiqueta, contexto) {
  const inicio = Date.now();
  try {
    const res = await fetch(URL_IA, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: 'Eres la IA de un grupo de WhatsApp. Responde breve.' },
          { role: 'user', content: `${contexto}\n\n¿De qué trata el grupo? Responde en una frase.` },
        ],
        max_tokens: 128,
        temperature: 0.7,
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: AbortSignal.timeout(300 * 1000),
    });
    const json = await res.json().catch(() => null);
    const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
    if (!res.ok) return { prueba: etiqueta, caracteres: contexto.length, segundos, error: json?.error?.message || `HTTP ${res.status}` };
    return {
      prueba: etiqueta,
      caracteres: contexto.length,
      segundos,
      tokens_entrada: json.usage?.prompt_tokens,
      tokens_salida: json.usage?.completion_tokens,
    };
  } catch (e) {
    return { prueba: etiqueta, caracteres: contexto.length, segundos: ((Date.now() - inicio) / 1000).toFixed(1), error: e.message };
  }
}

// Usa el resumen y los mensajes reales del grupo, con el mismo límite de caracteres que !ia3 (MAX_HISTORIAL)
function contextoReal(groupJid) {
  const resumen = Historial.leerResumen(groupJid).trim();
  const mensajes = Historial.recientes([{ jid: groupJid, nombre: 'grupo' }], MAX_HISTORIAL - resumen.length);
  return `${resumen ? `Resumen de mensajes anteriores:\n${resumen}\n\n` : ''}${mensajes.join('\n') || '(sin mensajes guardados)'}`;
}

(async () => {
  const grupo = process.argv[2];
  const resultados = [];
  if (grupo?.endsWith('@g.us')) {
    resultados.push(await pedir('historial real', contextoReal(grupo)));
  } else {
    for (const n of TAMANOS) {
      console.log(`Midiendo ${n} caracteres...`);
      resultados.push(await pedir(`sintético ${n}`, historial(n)));
    }
  }
  console.table(resultados);
})();

