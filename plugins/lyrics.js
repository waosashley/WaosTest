const { consultar, responder } = require('../lib/stellarwa');

module.exports = {
  name: 'lyrics',
  aliases: ['letra'],
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!lyrics <canción> <artista>*' });

    await reply({ text: '🔎 Buscando la letra...' });
    try {
      await responder(reply, await consultar('/tools/lyrics', { query: texto }));
    } catch (e) {
      console.error('[LYRICS]', e.message);
      await reply({ text: `❌ !lyrics falló: ${e.message}` });
    }
  },
};
