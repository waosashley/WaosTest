const { consultar, PALABRAS_PROHIBIDAS: PROHIBIDAS } = require('../lib/stellarwa');

const MAX_RESULTADOS = 10;

module.exports = {
  name: 'buscarsticker',
  public: true,
  run: async ({ args, reply }) => {
    const query = args.join(' ').trim();
    if (!query) return reply({ text: 'Uso: *!buscarsticker <texto>*' });
    const normal = query.toLowerCase();
    if (PROHIBIDAS.some(w => normal.includes(w))) return;

    try {
      const { json } = await consultar('/stickerly/search', { query });
      const packs = (json.resultados || []).slice(0, MAX_RESULTADOS);
      if (packs.length === 0) return reply({ text: `🔎 No encontré packs de stickers para *${query}*.` });

      const lineas = packs.map((p, i) =>
        `${i + 1}. *${p.name.trim()}* (${p.stickerCount} stickers${p.isAnimated ? ', animados' : ''})\n   por ${p.author} · ${p.url}`);
      return reply({ text: `🔎 Packs de stickers para *${query}*:\n\n${lineas.join('\n\n')}` });
    } catch (e) {
      console.error('[BUSCARSTICKER]', e.message);
      return reply({ text: `❌ No pude buscar stickers: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
