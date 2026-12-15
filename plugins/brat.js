const sharp = require('sharp');
const { consultar, buscarUrl } = require('../lib/stellarwa');

// WhatsApp muestra los stickers en 512x512 webp; la imagen se ajusta sin recortar y con fondo transparente
async function aSticker(imagen) {
  return sharp(imagen)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 80 })
    .toBuffer();
}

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
