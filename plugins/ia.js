const { gptPrompt } = require('../lib/stellarwa');
const Historial = require('../lib/historial');
const Nombres = require('../lib/nombres');
const U = require('../lib/utils');

// Límite del historial en el prompt: el POST aguanta ~100000 caracteres; se deja mucho margen
const MAX_HISTORIAL = 20000;
const MAX_PREGUNTA = 1000;

function construirPrompt(grupo, preguntante, admins, mensajes) {
  return [
    `Eres la IA del grupo de WhatsApp "${grupo}". Responde a ${preguntante} usando la información de este grupo.`,
    'Si la respuesta no está en los datos, dilo sin inventar.',
    `Administradores del grupo: ${admins.join(', ') || 'ninguno'}.`,
    'Mensajes recientes del grupo (de más antiguo a más reciente):',
    mensajes,
  ].join('\n');
}

module.exports = {
  name: 'ia',
  public: true,
  run: async ({ sock, groupJid, senderJid, args, reply }) => {
    const pregunta = args.join(' ').trim().slice(0, MAX_PREGUNTA);
    if (!pregunta) return reply({ text: 'Uso: *!ia <pregunta>* (funciona en grupos)' });
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !ia solo funciona en grupos.' });

    try {
      const meta = await sock.groupMetadata(groupJid);
      const admins = [];
      for (const p of meta.participants.filter(p => p.admin)) {
        admins.push(await Nombres.obtener(sock, p.id) || U.userNum(p.id));
      }
      const preguntante = await Nombres.obtener(sock, senderJid) || U.userNum(senderJid);

      const sinHistorial = construirPrompt(meta.subject, preguntante, admins, '');
      const mensajes = Historial.recientes(groupJid, MAX_HISTORIAL - sinHistorial.length);
      const prompt = construirPrompt(meta.subject, preguntante, admins, mensajes.join('\n') || '(sin mensajes guardados)');

      const respuesta = await gptPrompt(prompt, pregunta);
      return reply({ text: respuesta.slice(0, 4000) });
    } catch (e) {
      console.error('[IA]', e.message);
      await reply({ text: `❌ !ia falló: ${e.message}` });
    }
  },
};
