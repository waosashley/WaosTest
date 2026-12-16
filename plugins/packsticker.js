const { consultar } = require('../lib/stellarwa');

const MAX_STICKERS = 30;
const PAUSA_MS = 1000;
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
  run: async ({ args, reply }) => {
    const codigo = (args[0] || '').trim();
    if (!CODIGO_PACK.test(codigo)) return reply({ text: 'Uso: *!buscarsticker <texto>* y toca el pack que quieras' });

    try {
      const { json } = await consultar('/stickerly/detail', { url: `https://sticker.ly/s/${codigo}` });
      const detalles = json.detalles || {};
      const stickers = (detalles.stickers || []).filter(s => s.imageUrl).slice(0, MAX_STICKERS);
      if (stickers.length === 0) return reply({ text: '🔎 Ese pack no tiene stickers que pueda enviar.' });

      await reply({ text: `📦 Enviando ${stickers.length} stickers de *${(detalles.name || 'pack').trim()}*...` });
      let enviados = 0;
      for (const sticker of stickers) {
        try {
          const buffer = await descargarSticker(sticker.imageUrl);
          await reply({ sticker: buffer });
          enviados++;
        } catch (e) {
          console.warn('[PACKSTICKER] sticker omitido:', e.message);
        }
        await sleep(PAUSA_MS);
      }
      if (enviados === 0) return reply({ text: '❌ No pude enviar ningún sticker del pack.' });
    } catch (e) {
      console.error('[PACKSTICKER]', e.message);
      return reply({ text: `❌ No pude obtener el pack: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
