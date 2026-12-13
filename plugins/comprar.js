const E = require('../lib/economy');
const M = require('../lib/mercado');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

module.exports = {
  name: 'comprar',
  public: true,
  aliases: [],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const [clave, cantidad] = args;
    const n = Number(cantidad);
    if (!clave || !Number.isInteger(n) || n <= 0) return reply({ text: 'Uso: *!comprar <empresa> <cantidad>*. Mira las empresas con *!mercado*.' });
    E.perfil(groupJid, senderJid, msg.pushName);
    const r = M.comprar(groupJid, senderJid, clave, n);
    if (r.error) return reply({ text: `❌ ${r.error}` });
    const saldo = E.perfil(groupJid, senderJid).saldo;
    return reply({ text: `🛒 Compraste *${r.n}* acciones de *${r.nombre}* a ${r.precio} (total ${r.total}). Cartera: ${saldo}.` });
  },
};
