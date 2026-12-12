const { consultar, buscarUrl } = require('../lib/stellarwa');

module.exports = {
  name: 'brat',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!brat <texto>*' });

    try {
      const resultado = await consultar('/tools/brat', { text: texto });
      if (resultado.buffer) {
        if (resultado.mimetype === 'image/webp') return reply({ sticker: resultado.buffer });
        return reply({ image: resultado.buffer });
      }
      const url = buscarUrl(resultado.json);
      if (!url) throw new Error('la API no devolvió una imagen');
      return reply({ sticker: { url } });
    } catch (e) {
      console.error('[BRAT]', e.message);
      await reply({ text: `❌ !brat falló: ${e.message}` });
    }
  },
};
