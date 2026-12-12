const { consultar, responder } = require('../lib/stellarwa');

module.exports = {
  name: 'ytplay',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!ytplay <nombre o enlace de YouTube>*' });

    const params = /^https?:\/\//i.test(texto) ? { url: texto, type: 'mp3' } : { query: texto, type: 'mp3' };
    await reply({ text: '⏳ Buscando y descargando de YouTube...' });
    try {
      const resultado = await consultar('/dl/youtubeplay', params);
      await responder(reply, resultado);
    } catch (e) {
      console.error('[YTPLAY]', e.message);
      await reply({ text: `❌ !ytplay falló: ${e.message}` });
    }
  },
};
