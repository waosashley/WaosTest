const IA = require('./ia');
const U = require('../lib/utils');

const URL_IA = process.env.IA3_URL || 'http://127.0.0.1:8080/v1/chat/completions';
const TIMEOUT_MS = 120_000;
const PRESUPUESTO_CARACTERES = 1000;
const ARCHIVO_MEMORIA = 'ia3Memoria.json';
let ocupado = false;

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
    const comando = `${U.getPrefix()}ia3`;
    if (!groupJid?.endsWith('@g.us')) return reply({ text: `❌ ${comando} solo funciona en grupos.` });
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden usar este comando.' });

    if ((args[0] || '').toLowerCase() === 'memory') {
      const modo = (args[1] || '').toLowerCase();
      if (modo !== 'on' && modo !== 'off') return reply({ text: `Uso: *${comando} memory on|off*` });
      const datos = U.loadJSON(ARCHIVO_MEMORIA, {});
      datos[groupJid] = modo === 'on';
      U.saveJSON(ARCHIVO_MEMORIA, datos);
      return reply({ text: `✅ Memoria ${modo === 'on' ? 'activada' : 'desactivada (sin historial)'} en este grupo.` });
    }

    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: `Uso: *${comando} <pregunta>* o *${comando} memory on|off*` });
    if (ocupado) return reply({ text: '⏳ La IA está atendiendo otra pregunta. Intenta en un momento.' });

    ocupado = true;
    try {
      if (U.loadJSON(ARCHIVO_MEMORIA, {})[groupJid] === false) {
        const texto = await localPrompt(null, pregunta);
        return await reply({ text: texto });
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
