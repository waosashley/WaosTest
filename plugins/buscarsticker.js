const { consultar, PALABRAS_PROHIBIDAS: PROHIBIDAS } = require('../lib/stellarwa');
const { sendMenu } = require('./menu');

const MAX_RESULTADOS = 10;
const MAX_TITULO = 24;
const MAX_DESCRIPCION = 72;

const recortar = (texto, max) => (texto.length > max ? texto.slice(0, max - 1) + '…' : texto);

module.exports = {
  name: 'buscarsticker',
  public: true,
  run: async ({ args, reply, sock, groupJid }) => {
    const query = args.join(' ').trim();
    if (!query) return reply({ text: 'Uso: *!buscarsticker <texto>*' });
    const normal = query.toLowerCase();
    if (PROHIBIDAS.some(w => normal.includes(w))) return;

    try {
      const { json } = await consultar('/stickerly/search', { query });
      const packs = (json.resultados || []).slice(0, MAX_RESULTADOS);
      if (packs.length === 0) return reply({ text: `🔎 No encontré packs de stickers para *${query}*.` });

      const rows = packs.map(p => ({
        title: recortar(p.name.trim() || 'Pack sin nombre', MAX_TITULO),
        description: recortar(`${p.stickerCount} stickers${p.isAnimated ? ' animados' : ''} · ${p.author}`, MAX_DESCRIPCION),
        id: `!packsticker ${p.url.split('/').pop()}`,
      }));

      return sendMenu({
        sock, groupJid,
        body: `🔎 Packs de stickers para *${query}*\n\nToca uno para enviar sus stickers (máx. 30).`,
        buttonTitle: '📦 Elegir pack',
        sections: [{ title: 'Resultados', rows }],
      });
    } catch (e) {
      console.error('[BUSCARSTICKER]', e.message);
      return reply({ text: `❌ No pude buscar stickers: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
