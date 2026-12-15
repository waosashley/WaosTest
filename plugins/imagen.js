const { consultar, buscarUrl } = require('../lib/stellarwa');

// Palabras que no se buscan. Si una búsqueda las contiene, el comando no responde.
const PROHIBIDAS = ['porno', 'porn', 'gore', 'hentai', 'desnud', 'nude', 'nsfw', 'sexo', 'sex', 'xxx', 'rule34', 'pedofilia', 'zoofilia', 'necrofilia'];

module.exports = {
  name: 'imagen',
  aliases: ['img'],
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
