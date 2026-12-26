const { consultar, esInapropiado } = require('../lib/stellarwa');
const { sendMenu } = require('./menu');

const POR_PAGINA = 30;
const MAX_FILAS = 10;
const MAX_TITULO = 24;
const MAX_DESCRIPCION = 72;
const MAX_LISTADOS = 50;
const TTL_BUSQUEDA = 10 * 60 * 1000;

// id del mensaje de listado -> packs de esa página, para que !packall sepa qué juntar
const listados = new Map();
// búsqueda -> resultados, para no volver a consultar la API al cambiar de página
const busquedas = new Map();

const recortar = (texto, max) => (texto.length > max ? texto.slice(0, max - 1) + '…' : texto);

// WhatsApp limita cada sección de la lista a 10 filas, así que los resultados se parten en secciones
function secciones(titulo, filas) {
  const out = [];
  for (let i = 0; i < filas.length; i += MAX_FILAS) {
    out.push({ title: i === 0 ? titulo : `${titulo} (${out.length + 1})`, rows: filas.slice(i, i + MAX_FILAS) });
  }
  return out;
}

async function buscar(query) {
  const cache = busquedas.get(query);
  if (cache && Date.now() - cache.ts < TTL_BUSQUEDA) return cache.packs;
  const { json } = await consultar('/stickerly/search', { query });
  const packs = (json.resultados || []).filter(p => !esInapropiado(p.name, p.author));
  busquedas.set(query, { ts: Date.now(), packs });
  if (busquedas.size > MAX_LISTADOS) busquedas.delete(busquedas.keys().next().value);
  return packs;
}

module.exports = {
  name: 'buscarsticker',
  listados,
  buscar,
  public: true,
  run: async ({ args, reply, sock, groupJid }) => {
    // Texto normal, o "<texto> |pag N" desde el botón de página siguiente
    const texto = args.join(' ').trim();
    const pagina = texto.match(/^(.*?)\s*\|pag\s+(\d+)$/i);
    const query = (pagina ? pagina[1] : texto).trim();
    const numero = pagina ? Number(pagina[2]) : 1;
    if (!query) return reply({ text: 'Uso: *!buscarsticker <texto>*' });
    if (esInapropiado(query)) return;

    try {
      const packs = await buscar(query);
      if (packs.length === 0) return reply({ text: `🔎 No encontré packs de stickers para *${query}*.` });

      const total = Math.ceil(packs.length / POR_PAGINA);
      if (numero < 1 || numero > total) return reply({ text: `❌ La página ${numero} no existe (hay ${total}).` });
      const actuales = packs.slice((numero - 1) * POR_PAGINA, numero * POR_PAGINA);

      const rows = actuales.map(p => ({
        title: recortar(p.name.trim() || 'Pack sin nombre', MAX_TITULO),
        description: recortar(`${p.stickerCount} stickers${p.isAnimated ? ' animados' : ''} · ${p.author}`, MAX_DESCRIPCION),
        id: `!packsticker ${p.url.split('/').pop()}`,
      }));
      if (numero < total) {
        rows.push({ title: '➡️ Página siguiente', description: `Página ${numero + 1} de ${total}`, id: `!buscarsticker ${query} |pag ${numero + 1}` });
      }

      const id = await sendMenu({
        sock, groupJid,
        body: `🔎 Packs de stickers para *${query}*\n\nPágina ${numero} de ${total} · toca uno para enviar sus stickers.`,
        buttonTitle: '📦 Elegir pack',
        sections: secciones('Resultados', rows),
      });
      if (id) {
        listados.set(id, { codigos: actuales.map(p => p.url.split('/').pop()), query });
        if (listados.size > MAX_LISTADOS) listados.delete(listados.keys().next().value);
      }
    } catch (e) {
      console.error('[BUSCARSTICKER]', e.message);
      return reply({ text: `❌ No pude buscar stickers: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
