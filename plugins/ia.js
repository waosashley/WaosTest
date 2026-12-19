const { gptPrompt } = require('../lib/stellarwa');
const Historial = require('../lib/historial');
const Nombres = require('../lib/nombres');
const U = require('../lib/utils');

// Caracteres de historial que se envían; la petición va por query string, así que debe ser corta
const MAX_HISTORIAL = 2500;

module.exports = {
  name: 'ia',
  public: true,
  run: async ({ sock, groupJid, senderJid, args, reply }) => {
    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: 'Uso: *!ia <pregunta>* (funciona en grupos)' });
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !ia solo funciona en grupos.' });

    try {
      const meta = await sock.groupMetadata(groupJid);
      const admins = [];
      for (const p of meta.participants.filter(p => p.admin)) {
        admins.push(await Nombres.obtener(sock, p.id) || U.userNum(p.id));
      }
      const preguntante = await Nombres.obtener(sock, senderJid) || U.userNum(senderJid);
      const mensajes = Historial.recientes(groupJid, MAX_HISTORIAL);

      const prompt = [
        `Eres la IA del grupo de WhatsApp "${meta.subject}". Responde a ${preguntante} usando la información de este grupo.`,
        'Si la respuesta no está en los datos, dilo sin inventar.',
        `Administradores del grupo: ${admins.join(', ') || 'ninguno'}.`,
        'Mensajes recientes del grupo (de más antiguo a más reciente):',
        mensajes.join('\n') || '(sin mensajes guardados)',
      ].join('\n');

      const respuesta = await gptPrompt(prompt, pregunta);
      return reply({ text: respuesta.slice(0, 4000) });
    } catch (e) {
      console.error('[IA]', e.message);
      await reply({ text: `❌ !ia falló: ${e.message}` });
    }
  },
};
