const { consultar, esInapropiado } = require('../lib/stellarwa');
const { enviarPack } = require('../lib/stickerpack');
const Procesos = require('../lib/procesos');
const sharp = require('sharp');

const CODIGO_PACK = /^[A-Za-z0-9]{4,12}$/;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function descargarSticker(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = {
  descargarSticker,
  name: 'packsticker',
  public: true,
  run: ({ args, reply, sock, groupJid, senderJid }) => Procesos.seguir('packsticker', { grupo: groupJid, usuario: senderJid, detalle: 'descargando stickers' }, async proceso => {
    const codigo = (args[0] || '').trim();
    if (!CODIGO_PACK.test(codigo)) return reply({ text: 'Uso: *!buscarsticker <texto>* y toca el pack que quieras' });

    try {
      const { json } = await consultar('/stickerly/detail', { url: `https://sticker.ly/s/${codigo}` });
      const detalles = json.detalles || {};
      if (esInapropiado(detalles.name, detalles.author?.name, detalles.author?.username)) return reply({ text: '🔞 Ese pack no está permitido.' });
      const stickers = (detalles.stickers || []).filter(s => s.imageUrl);
      if (stickers.length === 0) return reply({ text: '🔎 Ese pack no tiene stickers que pueda enviar.' });

      const nombre = (detalles.name || 'Pack').trim();
      await reply({ text: `📦 Preparando el pack *${nombre}* (${stickers.length} stickers)...` });

      const buffers = [];
      for (const [i, sticker] of stickers.entries()) {
        proceso.actualizar((i / stickers.length) * 50, 'descargando stickers');
        try {
          buffers.push({ buffer: await descargarSticker(sticker.imageUrl), isAnimated: sticker.isAnimated });
        } catch (e) {
          console.warn('[PACKSTICKER] sticker omitido:', e.message);
        }
      }
      if (buffers.length === 0) return reply({ text: '❌ No pude descargar ningún sticker del pack.' });

      const publisher = (detalles.author?.name || detalles.author?.username || 'ashp-bot').trim();
      try {
        const trayPng = await sharp(buffers[0].buffer).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        await enviarPack(sock, groupJid, { nombre, publisher, stickers: buffers, trayPng, onProgreso: (i, n) => { proceso.verificar(); proceso.actualizar(50 + (i / n) * 50, 'empaquetando stickers'); } });
      } catch (e) {
        console.error('[PACKSTICKER]', e.message);
        return reply({ text: `❌ No pude enviar el pack: ${String(e.message).slice(0, 160)}` });
      }
    } catch (e) {
      console.error('[PACKSTICKER]', e.message);
      return reply({ text: `❌ No pude obtener el pack: ${String(e.message || e).slice(0, 160)}` });
    }
  }),
};
