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

const HTML_PRUEBA = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:16px;background:#0b0b0f;color:#f2f2f2;font-family:sans-serif}h2{margin:0 0 10px;color:#ff3b4e}button{background:#ff3b4e;color:#fff;border:0;border-radius:10px;padding:10px 14px;font-size:16px;margin:4px 4px 4px 0}.caja{background:#17171f;border:1px solid #333;border-radius:10px;padding:12px;margin:8px 0}</style></head><body><h2>HTML basico</h2><p>Tarjeta AIRich de prueba enviada por el bot.</p><div class="caja">Si ves esto, el richResponseMessage se renderizó.</div></body></html>`;

module.exports = {
  name: 'menu2',
  aliases: [],
  public: true,
  run: async ({ args, sock, groupJid, msg }) => {
    const key = (args[0] || '').toLowerCase();
    if (key === 'airich') {
      const ok = await U.enviarAIRich(sock, groupJid, {
        titulo: 'Prueba AIRich',
        html: HTML_PRUEBA,
        fallback: '⚠️ AIRich no soportado en este cliente. (Prueba de tarjeta HTML)',
        quoted: msg,
      });
      if (ok) await sock.sendMessage(groupJid, { text: '✅ AIRich enviado (revisa si se renderizó).' }, { quoted: msg }).catch(() => {});
      return;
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
