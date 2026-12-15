const sharp = require('sharp');

// WhatsApp muestra los stickers en 512x512 webp; la imagen se ajusta sin recortar y con fondo transparente
async function aSticker(imagen) {
  return sharp(imagen)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 80 })
    .toBuffer();
}

module.exports = { aSticker };
