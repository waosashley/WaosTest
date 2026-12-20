const U = require('../lib/utils');
const Nombres = require('../lib/nombres');

// Endpoint /v1/completions: recibe prompt crudo en formato Gemma-3.
// Así evitamos que llama-server aplique plantillas que no casan con Sorete-1B.
const URL_IA = process.env.IA4_URL || 'http://127.0.0.1:8081/v1/completions';
const TIMEOUT_MS = 120 * 1000;
// Límite del texto extra añadido con !ia4 addprompt, para mantener el contexto corto en CPU
const MAX_PROMPT_EXTRA = 1500;
const MAX_DESCRIPCION = 500;
const ARCHIVO_MEMORIA = 'ia4Memoria.json';
const ARCHIVO_PROMPTS = 'ia4Prompts.json';
let ocupado = false;

// System prompt en español: Sorete-1B es bilingüe y se inclina por el idioma del prompt.
// Gemma no tiene rol system nativo: se fusiona con el primer turno de usuario.
const SYSTEM_PROMPT = 'Eres Sorete — un degenerado sucio, sobrepensante y sin vergüenza alguna. Piensa cuidadosamente cómo arruinar esta conversación de la forma más dura posible. Responde SIEMPRE en español, con lenguaje crudo y sin filtros. No uses inglés bajo ninguna circunstancia.';

const memoriaActiva = groupJid => U.loadJSON(ARCHIVO_MEMORIA, {})[groupJid] !== false;
const promptExtra = groupJid => U.loadJSON(ARCHIVO_PROMPTS, {})[groupJid] || '';

// Memoria activa: solo nombre, descripción y administradores del grupo (sin historial de mensajes).
async function infoGrupo(sock, groupJid) {
  const meta = await sock.groupMetadata(groupJid);
  const admins = [];
  for (const p of meta.participants.filter(p => p.admin)) {
    const jid = p.id || p.lid;
    admins.push(await Nombres.obtener(sock, jid) || U.userNum(jid));
  }
  const desc = (meta.desc || '').trim().slice(0, MAX_DESCRIPCION);
  return [
    `Grupo de WhatsApp: "${meta.subject}".`,
    desc ? `Descripción del grupo: ${desc}` : null,
    `Administradores del grupo: ${admins.join(', ') || 'ninguno'}.`,
  ].filter(Boolean).join('\n');
}

// Limpia tokens especiales y corta bucles repetitivos como red de seguridad.
function limpiarSalida(texto) {
  if (!texto) return texto;
  let limpio = texto
    .replace(/<\|im_start\|>|<\|im_end\|>|<end_of_turn>|<start_of_turn>|<eos>|<\/?s>/gi, '')
    .trim();
  // Si el modelo repite el mismo bloque dos veces, cortamos en la primera mitad.
  const mitad = Math.floor(limpio.length / 2);
  if (mitad > 80) {
    const bloque = limpio.slice(0, mitad);
    if (limpio.slice(mitad).includes(bloque.slice(0, 60))) {
      limpio = bloque.trim();
    }
  }
  // Tope duro de seguridad para no inundar WhatsApp.
  if (limpio.length > 1200) limpio = limpio.slice(0, 1200).trimEnd() + '…';
  return limpio;
}

// Backend con la misma firma que deepseekPrompt(prompt, texto) usada por !ia2.
async function localPrompt(prompt, texto) {
  // Formato exacto de Gemma-3: <start_of_turn>user\n...<end_of_turn>\n<start_of_turn>model\n
  // El system prompt se antepone al primer mensaje del usuario.
  const userContent = `${SYSTEM_PROMPT}${prompt ? '\n\n' + prompt : ''}\n\n${texto}`;
  const promptFormateado = `<start_of_turn>user\n${userContent}<end_of_turn>\n<start_of_turn>model\n`;

  const res = await fetch(URL_IA, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: promptFormateado,
      n_predict: 200,
      temperature: 0.78,
      top_p: 0.92,
      top_k: 50,
      repeat_penalty: 1.08,
      min_p: 0.05,
      stop: ['<end_of_turn>', '<start_of_turn>'],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message || `servidor local respondió ${res.status}`);
  // /v1/completions devuelve choices[0].text; algunos builds devuelven content directo.
  const crudo = (json?.choices?.[0]?.text ?? json?.content ?? '').trim();
  const resultado = limpiarSalida(crudo);
  if (!resultado) throw new Error('la IA local no devolvió respuesta');
  return resultado;
}

module.exports = {
  name: 'ia4',
  public: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply }) => {
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !ia4 solo funciona en grupos.' });
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'memory') {
      if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden cambiar la memoria de !ia4.' });
      const modo = (args[1] || '').toLowerCase();
      if (modo !== 'on' && modo !== 'off') return reply({ text: 'Uso: *!ia4 memory on* o *!ia4 memory off*' });
      const datos = U.loadJSON(ARCHIVO_MEMORIA, {});
      datos[groupJid] = modo === 'on';
      U.saveJSON(ARCHIVO_MEMORIA, datos);
      return reply({ text: `✅ Memoria de !ia4 ${modo === 'on' ? 'activada (nombre, descripción y admins del grupo)' : 'desactivada (sin contexto del grupo)'} en este grupo.` });
    }

    if (sub === 'addprompt') {
      if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden añadir al prompt de !ia4.' });
      const texto = args.slice(1).join(' ').trim();
      if (!texto) return reply({ text: 'Uso: *!ia4 addprompt <texto>*' });
      const prompts = U.loadJSON(ARCHIVO_PROMPTS, {});
      const nuevo = [prompts[groupJid], texto].filter(Boolean).join('\n');
      if (nuevo.length > MAX_PROMPT_EXTRA) return reply({ text: `❌ El prompt extra no puede superar ${MAX_PROMPT_EXTRA} caracteres (actual: ${(prompts[groupJid] || '').length}).` });
      prompts[groupJid] = nuevo;
      U.saveJSON(ARCHIVO_PROMPTS, prompts);
      return reply({ text: `✅ Texto añadido al prompt de !ia4 (${nuevo.length}/${MAX_PROMPT_EXTRA} caracteres).` });
    }

    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden usar este comando.' });
    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: 'Uso: *!ia4 <pregunta>*, *!ia4 memory on|off* o *!ia4 addprompt <texto>*' });
    if (ocupado) return reply({ text: '⏳ La IA está atendiendo otra pregunta. Intenta en un momento.' });

    ocupado = true;
    try {
      const extra = promptExtra(groupJid);
      const contexto = memoriaActiva(groupJid) ? await infoGrupo(sock, groupJid) : '';
      const prompt = [extra, contexto].filter(Boolean).join('\n\n') || null;
      const texto = await localPrompt(prompt, pregunta);
      return reply({ text: texto });
    } catch (e) {
      console.error('[IA4]', e.message);
      await reply({ text: `❌ No pude consultar la IA. ${String(e.message || e).slice(0, 160)}` });
    } finally {
      ocupado = false;
    }
  },
};
