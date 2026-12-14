const E = require('../lib/economy');

const articulosTexto = () => E.TIENDA.map(a => `*${a.id}.* ${a.nombre} · ${a.precio} monedas\n   _${a.desc}_ (!buy ${a.clave})`).join('\n');

const USO_BUY = 'Uso: *!buy <id o nombre> [cantidad]* (ej: !buy 1 2)';

module.exports = [
  {
    name: 'shop',
    public: true,
    aliases: ['tienda'],
    run: async ({ groupJid, reply }) => {
      if (!E.activa(groupJid)) return;
      return reply({ text: `🛒 *Tienda*\n\n${articulosTexto()}` });
    },
  },
  {
    name: 'buy',
    public: true,
    run: async ({ groupJid, senderJid, msg, args, reply }) => {
      if (!E.activa(groupJid)) return;
      const item = E.buscarArticulo(args[0]);
      if (!item) return reply({ text: `❌ No existe ese artículo.\n${USO_BUY}` });
      const n = args[1] === undefined ? 1 : Number(args[1]);
      if (!Number.isInteger(n) || n <= 0 || n > 100) return reply({ text: `❌ Cantidad inválida (1 a 100).\n${USO_BUY}` });
      E.perfil(groupJid, senderJid, msg.pushName);
      const r = E.comprar(groupJid, senderJid, item, n);
      if (r.error) return reply({ text: `❌ ${r.error}` });
      return reply({ text: `🧾 Compraste *${r.n}* × ${item.nombre} por *${r.coste}* monedas.` });
    },
  },
  {
    name: 'inv',
    public: true,
    aliases: ['inventory', 'bag'],
    run: async ({ groupJid, senderJid, msg, reply }) => {
      if (!E.activa(groupJid)) return;
      const p = E.perfil(groupJid, senderJid, msg.pushName);
      const filas = E.TIENDA
        .filter(a => p.inv[a.clave] > 0)
        .map(a => `• ${a.nombre}: *${p.inv[a.clave]}*`);
      const estados = [];
      if (p.escudoHasta > Date.now()) estados.push(`🛡️ Escudo activo por ${E.formatoTiempo(p.escudoHasta - Date.now())}`);
      if (p.ganzuaActiva) estados.push('🔓 Ganzúa lista para tu próximo robo');
      const cuerpo = filas.length ? filas.join('\n') : 'Tu inventario está vacío. Mira !shop.';
      return reply({ text: `🎒 *Inventario*\n${cuerpo}${estados.length ? `\n\n${estados.join('\n')}` : ''}` });
    },
  },
  {
    name: 'use',
    public: true,
    aliases: ['usar'],
    run: async ({ groupJid, senderJid, msg, args, reply }) => {
      if (!E.activa(groupJid)) return;
      const item = E.buscarArticulo(args[0]);
      if (!item) return reply({ text: 'Uso: *!use <artículo>* (ej: !use escudo). Mira tus objetos con !inv.' });
      E.perfil(groupJid, senderJid, msg.pushName);
      const r = E.usar(groupJid, senderJid, item);
      if (r.error) return reply({ text: `❌ ${r.error}` });
      return reply({ text: `✅ ${r.mensaje}` });
    },
  },
];
