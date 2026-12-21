const U = require('../lib/utils');
const { categorias } = require('./menu');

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

// Baileys 7.1.0 (lockfile) no soporta `interactive` en sendMessage: se usa relayMessage con el nodo biz, igual que menu.js
const aNativo = b => (b.type === 'single_select'
  ? { name: 'single_select', buttonParamsJson: JSON.stringify({ title: b.title, sections: b.sections }) }
  : { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: b.text, id: b.id }) });

async function enviar(sock, groupJid, body, buttons) {
  await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header: { title: U.getBotName(), hasMediaAttachment: false },
      body: { text: U.aPrefijo(body) },
      footer: { text: 'Menú' },
      nativeFlowMessage: { buttons: buttons.map(aNativo) },
    },
  }, {
    additionalNodes: [{
      tag: 'biz',
      attrs: {},
      content: [{
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
      }],
    }],
  });
}

module.exports = {
  name: 'menu2',
  aliases: [],
  public: true,
  run: async ({ args, sock, groupJid, msg }) => {
    const key = (args[0] || '').toLowerCase();
    if (key === 'juegos') {
      const { sendArcade, listText } = require('@qadeer-xtech/rich/games');
      await sendArcade(sock, groupJid, 'all', { prefix: U.getPrefix() });
      await sock.sendMessage(groupJid, { text: listText(U.getPrefix()) });
      return;
    }
    if (key === 'airich') {
      // richResponseMessage exige firma de Meta (solo bots oficiales). Se usa tarjeta nativa con botones.
      return enviar(sock, groupJid,
        '*Tarjeta de prueba*\n\nSi ves este mensaje con botones, los menús interactivos funcionan en tu cliente.',
        [
          { type: 'quick_reply', id: '!menu2', text: '🔙 Volver al menú' },
          { type: 'quick_reply', id: '!menu', text: '📖 Menú clásico' },
        ]);
    }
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
    return enviar(sock, groupJid, '*Lista de comandos*\n\nElige una categoría.', [
      { type: 'single_select', title: '📖 Ver categorías', sections: secciones('Categorías', filas) },
      { type: 'quick_reply', id: '!menu', text: '📖 Menú clásico' },
    ]);
  },
};
