const { consultar, esInapropiado } = require('../lib/stellarwa');
const { enviarPack } = require('../lib/stickerpack');
const sharp = require('sharp');

const CODIGO_PACK = /^[A-Za-z0-9]{4,12}$/;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function descargarSticker(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = {
  name: 'packsticker',
  public: true,
  run: async ({ args, reply, sock, groupJid }) => {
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
      for (const sticker of stickers) {
        try {
          buffers.push({ buffer: await descargarSticker(sticker.imageUrl), isAnimated: sticker.isAnimated });
        } catch (e) {
          console.warn('[PACKSTICKER] sticker omitido:', e.message);
        }
      }
      if (buffers.length === 0) return reply({ text: '❌ No pude descargar ningún sticker del pack.' });

      const publisher = (detalles.author?.name || detalles.author?.username || 'ashp-bot').trim();
      const grupos = [buffers.filter(s => !s.isAnimated), buffers.filter(s => s.isAnimated)].filter(g => g.length);
      let omitidos = 0;
      try {
        for (const grupo of grupos) {
          // WhatsApp exige al menos 3 stickers por pack; los que sobran no se pueden enviar
          if (grupo.length < 3) {
            omitidos += grupo.length;
            continue;
          }
          const trayPng = await sharp(grupo[0].buffer).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
          const nombreGrupo = grupos.length > 1 && grupo[0].isAnimated ? `${nombre} (animados)` : nombre;
          await enviarPack(sock, groupJid, { nombre: nombreGrupo, publisher, stickers: grupo, trayPng });
        }
        if (omitidos) await reply({ text: `ℹ️ ${omitidos} sticker(s) no se enviaron porque no alcanzan el mínimo de 3 por pack.` });
      } catch (e) {
        console.error('[PACKSTICKER]', e.message);
        return reply({ text: `❌ No pude enviar el pack: ${String(e.message).slice(0, 160)}` });
      }
    } catch (e) {
      console.error('[PACKSTICKER]', e.message);
      return reply({ text: `❌ No pude obtener el pack: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
