const { consultar, esInapropiado } = require('../lib/stellarwa');
const { sendMenu } = require('./menu');

const MAX_FILAS = 10;
const MAX_TITULO = 24;
const MAX_DESCRIPCION = 72;

const recortar = (texto, max) => (texto.length > max ? texto.slice(0, max - 1) + '…' : texto);

// WhatsApp limita cada sección de la lista a 10 filas, así que los resultados se parten en secciones
function secciones(titulo, filas) {
  const out = [];
  for (let i = 0; i < filas.length; i += MAX_FILAS) {
    out.push({ title: i === 0 ? titulo : `${titulo} (${out.length + 1})`, rows: filas.slice(i, i + MAX_FILAS) });
  }
  return out;
}

module.exports = {
  name: 'buscarsticker',
  public: true,
  run: async ({ args, reply, sock, groupJid }) => {
    const query = args.join(' ').trim();
    if (!query) return reply({ text: 'Uso: *!buscarsticker <texto>*' });
    if (esInapropiado(query)) return;

    try {
      const { json } = await consultar('/stickerly/search', { query });
      const packs = (json.resultados || []).filter(p => !esInapropiado(p.name, p.author));

      if (packs.length === 0) return reply({ text: `🔎 No encontré packs de stickers para *${query}*.` });

      const rows = packs.map(p => ({
        title: recortar(p.name.trim() || 'Pack sin nombre', MAX_TITULO),
        description: recortar(`${p.stickerCount} stickers${p.isAnimated ? ' animados' : ''} · ${p.author}`, MAX_DESCRIPCION),
        id: `!packsticker ${p.url.split('/').pop()}`,
      }));

      return sendMenu({
        sock, groupJid,
        body: `🔎 Packs de stickers para *${query}*\n\nToca uno para enviar sus stickers.`,
        buttonTitle: '📦 Elegir pack',
        sections: secciones('Resultados', rows),
      });
    } catch (e) {
      console.error('[BUSCARSTICKER]', e.message);
      return reply({ text: `❌ No pude buscar stickers: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
