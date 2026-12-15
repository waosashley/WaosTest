const { consultar, buscarUrl } = require('../lib/stellarwa');
const { aSticker } = require('../lib/sticker');

module.exports = {
  name: 'brat',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!brat <texto>*' });

    try {
      const resultado = await consultar('/tools/brat', { text: texto });
      if (resultado.buffer) {
        const webp = resultado.mimetype === 'image/webp' ? resultado.buffer : await aSticker(resultado.buffer);
        return reply({ sticker: webp });
      }
      const url = buscarUrl(resultado.json);
      if (!url) throw new Error('la API no devolvió una imagen');
      const res = await fetch(url);
      if (!res.ok) throw new Error(`no pude descargar la imagen (HTTP ${res.status})`);
      return reply({ sticker: await aSticker(Buffer.from(await res.arrayBuffer())) });
    } catch (e) {
      console.error('[BRAT]', e.message);
      await reply({ text: `❌ !brat falló: ${e.message}` });
    }
  },
};
