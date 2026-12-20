const U = require('../lib/utils');

// Servidor llama.cpp local (API compatible con OpenAI) que corre con PM2
const URL_IA = process.env.IA3_URL || 'http://127.0.0.1:8080/v1/chat/completions';
const TIMEOUT_MS = 120 * 1000;
let ocupado = false;

module.exports = {
  name: 'ia3',
  run: async ({ senderJid, senderPn, args, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden usar este comando.' });

    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: 'Uso: *!ia3 <pregunta>*' });
    if (ocupado) return reply({ text: '⏳ La IA está atendiendo otra pregunta. Intenta en un momento.' });

    ocupado = true;
    try {
      const res = await fetch(URL_IA, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: pregunta }], max_tokens: 1024, temperature: 0.7, chat_template_kwargs: { enable_thinking: false } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`el servidor respondió ${res.status}`);
      const data = await res.json();
      const texto = data.choices?.[0]?.message?.content?.trim();
      return reply({ text: texto || 'No obtuve respuesta.' });
    } catch (e) {
      return reply({ text: `❌ No pude consultar la IA. ${String(e.message || e).slice(0, 160)}` });
    } finally {
      ocupado = false;
    }
  },
};
