const U = require('../lib/utils');
const Historial = require('../lib/historial');

// TEMPORAL: mide cuánto tarda el servidor local de !ia3 con el historial del grupo. Eliminar al terminar las pruebas.
const URL_IA = process.env.IA3_URL || 'http://127.0.0.1:8080/v1/chat/completions';
const MAX_HISTORIAL = 40000;

module.exports = {
  name: 'tiempoia3',
  run: async ({ groupJid, senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden usar este comando.' });
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ Solo funciona en grupos.' });

    const resumen = Historial.leerResumen(groupJid).trim();
    const mensajes = Historial.recientes([{ jid: groupJid, nombre: 'grupo' }], MAX_HISTORIAL - resumen.length);
    const contexto = `${resumen ? `Resumen de mensajes anteriores:\n${resumen}\n\n` : ''}${mensajes.join('\n') || '(sin mensajes guardados)'}`;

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
      const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
      const json = await res.json().catch(() => null);
      if (!res.ok) return reply({ text: `❌ Error tras ${segundos}s: ${json?.error?.message || `HTTP ${res.status}`}` });
      return reply({
        text: `⏱️ *Prueba !ia3*\n▸ Caracteres enviados: ${contexto.length}\n▸ Tiempo: ${segundos} s\n▸ Tokens de entrada: ${json.usage?.prompt_tokens}\n▸ Tokens de salida: ${json.usage?.completion_tokens}`,
      });
    } catch (e) {
      const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
      return reply({ text: `❌ Error tras ${segundos}s: ${e.message}` });
    }
  },
};
