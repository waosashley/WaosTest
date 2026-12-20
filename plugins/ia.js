const { gptPrompt } = require('../lib/stellarwa');
const Historial = require('../lib/historial');
const Nombres = require('../lib/nombres');
const U = require('../lib/utils');

// Con texto variado la API deja de responder hacia 60000 caracteres; 40000 deja margen
const MAX_HISTORIAL = 40000;
const MAX_PREGUNTA = 1000;

function construirPrompt(grupo, preguntante, admins, mensajes) {
  return [
    `Eres la IA de ${grupo}. Responde a ${preguntante} usando la información del historial.`,
    'Si la respuesta no está en los datos, dilo sin inventar.',
    'Para mencionar a alguien, escribe @ seguido de su nombre tal como aparece en los datos.',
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
  const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
  const todosGrupos = Object.values(await sock.groupFetchAllParticipating().catch(() => ({})));
  let descripcion = `el grupo de WhatsApp "${meta.subject}"`;
  let fuentes = [{ jid: groupJid, nombre: meta.subject }];
  if (comunidad) {
    const nombreComunidad = todosGrupos.find(g => g.id === comunidad)?.subject || meta.subject;
    descripcion = `la comunidad de WhatsApp "${nombreComunidad}" (mensajes de todos sus grupos)`;
    fuentes = todosGrupos.filter(g => g.id === groupJid || g.linkedParent === comunidad).map(g => ({ jid: g.id, nombre: g.subject }));
  }
  const participantes = [];
  for (const p of meta.participants) {
    const jid = p.id || p.lid;
    const nombre = await Nombres.obtener(sock, jid);
    if (nombre) participantes.push({ nombre, jid, admin: !!p.admin });
  }
  const admins = meta.participants.filter(p => p.admin).map(p => {
    const conocido = participantes.find(x => x.jid === (p.id || p.lid));
    return conocido ? conocido.nombre : U.userNum(p.id || p.lid);
  });
  const preguntante = await Nombres.obtener(sock, senderJid) || U.userNum(senderJid);

  const sinHistorial = construirPrompt(descripcion, preguntante, admins, '');
  const mensajes = Historial.recientes(fuentes, MAX_HISTORIAL - sinHistorial.length);
  const prompt = construirPrompt(descripcion, preguntante, admins, mensajes.join('\n') || '(sin mensajes guardados)');

  let texto = (await gptPrompt(prompt, pregunta)).slice(0, 4000);
  const mentions = [];
  const conteo = new Map();
  for (const x of participantes) conteo.set(x.nombre.toLowerCase(), (conteo.get(x.nombre.toLowerCase()) || 0) + 1);
  // Nombres más largos primero para que "@Ana Maria" no se confunda con "@Ana"
  const unicos = participantes.filter(x => conteo.get(x.nombre.toLowerCase()) === 1).sort((a, b) => b.nombre.length - a.nombre.length);
  for (const x of unicos) {
    const patron = new RegExp(`@${x.nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'giu');
    if (!patron.test(texto)) continue;
    texto = texto.replace(patron, `@${U.userNum(x.jid)}`);
    if (!mentions.includes(x.jid)) mentions.push(x.jid);
  }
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
