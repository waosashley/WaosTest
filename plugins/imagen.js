const { googleImage } = require('@bochilteam/scraper-images');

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
      const res = await googleImage(query);
      if (!Array.isArray(res) || res.length === 0) {
        console.warn(`[IMAGEN] sin resultados para "${query}" (respuesta: ${Array.isArray(res) ? 'array vacío' : typeof res})`);
        return;
      }
      const url = res[Math.floor(Math.random() * res.length)];
      await reply({ image: { url } });
    } catch (e) {
      console.error('[IMAGEN]', e.message);
    }
  },
};
