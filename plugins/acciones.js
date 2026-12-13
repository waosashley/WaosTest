const E = require('../lib/economy');
const M = require('../lib/mercado');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';
const USO = 'Uso:\n*!acciones comprar <empresa> <dinero|all>* (ej: !acciones comprar cyber 5000)\n*!acciones transferir <empresa> <cantidad|%> @usuario* (ej: 0.002%)';
const TRANSFERIR = ['transferir', 'transfer', 'trans'];
const COMPRAR = ['comprar', 'buy'];

module.exports = {
  name: 'acciones',
  public: true,
  aliases: [],
  run: async ({ groupJid, senderJid, msg, args, getTarget, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const sub = (args[0] || '').toLowerCase();
    E.perfil(groupJid, senderJid, msg.pushName);

    if (COMPRAR.includes(sub)) {
      const [, empresa, dinero] = args;
      if (!empresa || !dinero) return reply({ text: USO });
      const r = M.comprarPorMonto(groupJid, senderJid, empresa, dinero.toLowerCase());
      if (r.error) return reply({ text: `❌ ${r.error}` });
      const saldo = E.perfil(groupJid, senderJid).saldo;
      return reply({ text: `🛒 Compraste *${r.n}* acciones de *${r.nombre}* a ${r.precio} (total ${r.total}). Cartera: ${saldo}.` });
    }

    if (!TRANSFERIR.includes(sub)) return reply({ text: USO });
    const [, empresa, cantidad] = args;
    const destino = getTarget();
    if (!empresa || !cantidad || !destino) return reply({ text: USO });
    if (destino === senderJid) return reply({ text: '🤨 No puedes transferirte acciones a ti mismo.' });
    const n = M.cantidadAcciones(cantidad);
    if (!n) return reply({ text: '❌ Cantidad inválida. Usa un número de acciones o un porcentaje, como 0.002%.' });

    const r = M.transferir(groupJid, senderJid, destino, empresa, n);
    if (r.error) return reply({ text: `❌ ${r.error}` });
    return reply({
      text: `🔁 Transferiste *${r.n}* acciones de *${r.nombre}* (${r.porcentaje}%) a @${destino.split('@')[0]}.`,
      mentions: [destino],
    });
  },
};

