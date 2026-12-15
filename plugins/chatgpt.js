const { consultar } = require('../lib/stellarwa');

module.exports = {
  name: 'chatgpt',
  public: true,
  aliases: ['ia'],
  run: async ({ args, reply }) => {
    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: 'Uso: *!chatgpt <pregunta>* (o *!ia <pregunta>*)' });

    try {
      const { json } = await consultar('/ai/chatgpt', { text: pregunta });
      if (typeof json.result !== 'string' || !json.result.trim()) throw new Error('la API no devolvió respuesta');
      return reply({ text: json.result.slice(0, 4000) });
    } catch (e) {
      console.error('[CHATGPT]', e.message);
      await reply({ text: `❌ !chatgpt falló: ${e.message}` });
    }
  },
};
