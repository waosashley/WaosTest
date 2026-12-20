const IA = require('./ia');
const U = require('../lib/utils');
const { deepseekPrompt } = require('../lib/deepseek');

// Misma IA y mismo contexto que !ia (historial del grupo y perfiles), pero con DeepSeek como backend
module.exports = {
  name: 'ia2',
  public: true,
  run: async ctx => {
    const { sock, groupJid, senderJid, senderPn, args, reply } = ctx;
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 !ia2 es solo para owners y VIP.' });
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !ia2 solo funciona en grupos.' });

    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: 'Uso: *!ia2 <pregunta>*' });

    try {
      await IA.responderCon(deepseekPrompt, { sock, groupJid, senderJid, pregunta, reply });
    } catch (e) {
      console.error('[IA2]', e.message);
      await reply({ text: `❌ !ia2 falló: ${e.message}` });
    }
  },
};
