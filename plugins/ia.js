const { gptPrompt } = require('../lib/stellarwa');
const Historial = require('../lib/historial');
const Nombres = require('../lib/nombres');
const U = require('../lib/utils');

// Límite del historial en el prompt: 100000 funcionó y 300000 falló; se deja margen
const MAX_HISTORIAL = 80000;
const MAX_PREGUNTA = 1000;

function construirPrompt(grupo, preguntante, admins, mensajes) {
  return [
    `Eres la IA del grupo de WhatsApp "${grupo}". Responde a ${preguntante} usando la información de este grupo.`,
    'Si la respuesta no está en los datos, dilo sin inventar.',
    'Para mencionar a alguien, escribe su @número tal como aparece entre paréntesis.',
    `Administradores del grupo: ${admins.join(', ') || 'ninguno'}.`,
    'Mensajes recientes del grupo (de más antiguo a más reciente):',
    mensajes,
  ].join('\n');
}

// IDs de los mensajes que la IA ha enviado (persistidos para sobrevivir reinicios); las respuestas a estos mensajes también se contestan
const respuestasIA = new Set(U.loadJSON('iaRespuestas.json', []));
const MAX_RESPUESTAS = 1000;

function recordarRespuesta(id) {
  if (!id) return;
  respuestasIA.add(id);
  if (respuestasIA.size > MAX_RESPUESTAS) respuestasIA.delete(respuestasIA.values().next().value);
  U.saveJSON('iaRespuestas.json', [...respuestasIA]);
}

async function preguntar({ sock, groupJid, senderJid, pregunta }) {
  const meta = await sock.groupMetadata(groupJid);
  const jidPorNumero = new Map();
  for (const p of meta.participants) {
    for (const j of [p.id, p.lid]) if (j) jidPorNumero.set(U.userNum(j), p.id || p.lid);
  }
  const admins = [];
  for (const p of meta.participants.filter(p => p.admin)) {
    const num = U.userNum(p.id || p.lid);
    admins.push(`${await Nombres.obtener(sock, p.id) || num} (@${num})`);
  }
  const preguntante = await Nombres.obtener(sock, senderJid) || U.userNum(senderJid);

  const sinHistorial = construirPrompt(meta.subject, preguntante, admins, '');
  const mensajes = Historial.recientes(groupJid, MAX_HISTORIAL - sinHistorial.length);
  const prompt = construirPrompt(meta.subject, preguntante, admins, mensajes.join('\n') || '(sin mensajes guardados)');

  const respuesta = await gptPrompt(prompt, pregunta);
  const mentions = [];
  const texto = respuesta.slice(0, 4000).replace(/@(\d{5,})/g, (marca, num) => {
    const jid = jidPorNumero.get(num);
    if (!jid) return marca;
    if (!mentions.includes(jid)) mentions.push(jid);
    return marca;
  });
  return { texto, mentions };
}

module.exports = {
  name: 'ia',
  public: true,
  run: async ({ sock, groupJid, senderJid, args, reply }) => {
    const pregunta = args.join(' ').trim().slice(0, MAX_PREGUNTA);
    if (!pregunta) return reply({ text: 'Uso: *!ia <pregunta>* (funciona en grupos)' });
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !ia solo funciona en grupos.' });

    try {
      const { texto, mentions } = await preguntar({ sock, groupJid, senderJid, pregunta });
      const enviado = await reply({ text: texto, mentions });
      recordarRespuesta(enviado?.key?.id);
    } catch (e) {
      console.error('[IA]', e.message);
      await reply({ text: `❌ !ia falló: ${e.message}` });
    }
  },
  esRespuestaIA: id => !!id && respuestasIA.has(id),
  responderCita: async ({ sock, groupJid, senderJid, texto, reply }) => {
    const pregunta = (texto || '').trim().slice(0, MAX_PREGUNTA);
    if (!pregunta) return;
    const { texto: respuesta, mentions } = await preguntar({ sock, groupJid, senderJid, pregunta });
    const enviado = await reply({ text: respuesta, mentions });
    recordarRespuesta(enviado?.key?.id);
  },
};
