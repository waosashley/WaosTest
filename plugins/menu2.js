const U = require('../lib/utils');
const { categorias } = require('./menu');

const BOT_TITLE = '✨ ASHPPIE_BOT_V1.3 ✨';
const MAX_FILAS = 10;
const MAX_TITULO = 24;
const MAX_DESCRIPCION = 72;

const recortar = (texto, max) => (texto.length > max ? texto.slice(0, max - 1) + '…' : texto);

// WhatsApp limita cada lista a 10 filas, así que se parte en secciones
function secciones(titulo, filas) {
  const out = [];
  for (let i = 0; i < filas.length; i += MAX_FILAS) {
    out.push({ title: i === 0 ? titulo : `${titulo} (${out.length + 1})`, rows: filas.slice(i, i + MAX_FILAS) });
  }
  return out;
}

const botonVolver = { type: 'quick_reply', id: '!menu2', text: '🔙 Volver' };

async function enviar(sock, groupJid, body, buttons) {
  await sock.sendMessage(groupJid, {
    interactive: {
      header: { title: BOT_TITLE },
      body: U.aPrefijo(body),
      footer: 'Menú de prueba (interactivo)',
      nativeFlow: { buttons },
    },
  });
}

module.exports = {
  name: 'menu2',
  aliases: [],
  public: true,
  run: async ({ args, sock, groupJid }) => {
    const key = (args[0] || '').toLowerCase();
    const categoria = categorias.find(c => c.key === key);

    if (categoria) {
      const filas = categoria.items.map(([cmd, desc]) => ({
        id: U.aPrefijo(cmd.split(' ')[0]),
        title: recortar(U.aPrefijo(cmd), MAX_TITULO),
        description: recortar(desc, MAX_DESCRIPCION),
      }));
      return enviar(sock, groupJid, `*${categoria.title}*\n\nToca un comando para ejecutarlo.`, [
        { type: 'single_select', title: '📋 Elegir comando', sections: secciones(categoria.title, filas) },
        botonVolver,
      ]);
    }

    const filas = categorias.map(c => ({
      id: `!menu2 ${c.key}`,
      title: recortar(c.title, MAX_TITULO),
      description: `${c.items.length} comandos`,
    }));
    return enviar(sock, groupJid, '📋 *Lista de comandos*\n\nElige una categoría 👇', [
      { type: 'single_select', title: '📖 Ver categorías', sections: secciones('Categorías', filas) },
      { type: 'quick_reply', id: '!menu', text: '📖 Menú clásico' },
    ]);
  },
};
