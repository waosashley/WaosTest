const IA = require('./ia');
const U = require('../lib/utils');

// Servidor llama.cpp local (API compatible con OpenAI) que corre con PM2
const URL_IA = process.env.IA3_URL || 'http://127.0.0.1:8080/v1/chat/completions';
const TIMEOUT_MS = 120 * 1000;
// Caracteres totales de contexto (instrucciones + mensajes recientes) para responder en ~10 s en CPU
const PRESUPUESTO_CARACTERES = 1000;
const ARCHIVO_MEMORIA = 'ia3Memoria.json';
let ocupado = false;

const memoriaActiva = groupJid => U.loadJSON(ARCHIVO_MEMORIA, {})[groupJid] !== false;

// Backend con la misma firma que deepseekPrompt(prompt, texto) usada por !ia2. Sin prompt, solo envía la pregunta.
async function localPrompt(prompt, texto) {
  const res = await fetch(URL_IA, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [...(prompt ? [{ role: 'system', content: prompt }] : []), { role: 'user', content: texto }],
      max_tokens: 1024,
      temperature: 0.7,
      chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message || `servidor local respondió ${res.status}`);
  const resultado = json?.choices?.[0]?.message?.content?.trim();
  if (!resultado) throw new Error('la IA local no devolvió respuesta');
  return resultado;
}

module.exports = {
  name: 'ia3',
  public: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply }) => {
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !ia3 solo funciona en grupos.' });

    if ((args[0] || '').toLowerCase() === 'memory') {
      if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden cambiar la memoria de !ia3.' });
      const modo = (args[1] || '').toLowerCase();
      if (modo !== 'on' && modo !== 'off') return reply({ text: 'Uso: *!ia3 memory on* o *!ia3 memory off*' });
      const datos = U.loadJSON(ARCHIVO_MEMORIA, {});
      datos[groupJid] = modo === 'on';
      U.saveJSON(ARCHIVO_MEMORIA, datos);
      return reply({ text: `✅ Memoria de !ia3 ${modo === 'on' ? 'activada' : 'desactivada (sin historial)'} en este grupo.` });
    }

    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden usar este comando.' });
    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: 'Uso: *!ia3 <pregunta>* o *!ia3 memory on|off*' });
    if (ocupado) return reply({ text: '⏳ La IA está atendiendo otra pregunta. Intenta en un momento.' });

    ocupado = true;
    try {
      if (!memoriaActiva(groupJid)) {
        const texto = await localPrompt(null, pregunta);
        return reply({ text: texto });
      }
      await IA.responderConCompactado(localPrompt, { sock, groupJid, senderJid, pregunta, reply }, PRESUPUESTO_CARACTERES);
    } catch (e) {
      console.error('[IA3]', e.message);
      await reply({ text: `❌ No pude consultar la IA. ${String(e.message || e).slice(0, 160)}` });
    } finally {
      ocupado = false;
    }
  },
};


