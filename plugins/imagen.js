const { consultar, buscarUrl, PALABRAS_PROHIBIDAS: PROHIBIDAS } = require('../lib/stellarwa');

module.exports = {
  name: 'imagen',
  aliases: ['img', 'imagen', 'googleimg'], // !img busca en Google; el dibujo IA vive en !img2
  public: true,
  run: async ({ args, reply }) => {
    const query = args.join(' ').trim();
    if (!query) return;
    const normal = query.toLowerCase();
    if (PROHIBIDAS.some(w => normal.includes(w))) return;

    try {
      const resultado = await consultar('/search/googleimagen', { query });
      if (resultado.buffer) return reply({ image: resultado.buffer });
      const url = buscarUrl(resultado.json);
      if (!url) console.warn(`[IMAGEN] sin resultados para "${query}"`);
      else await reply({ image: { url } });
    } catch (e) {
      console.error('[IMAGEN]', e.message);
    }
  },
};
