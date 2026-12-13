const E = require('../lib/economy');
const M = require('../lib/mercado');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';
const USO = 'Uso: *!orden comprar <empresa> <cantidad> <precio>* (compra si baja a ese precio)\n*!orden vender <empresa> <cantidad> <precio>* (stop-loss: vende si baja de ese precio)\n*!orden ver* · *!orden cancelar <id>*';

module.exports = {
  name: 'orden',
  public: true,
  aliases: ['ordenes'],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'ver' || sub === '') return reply({ text: M.listarOrdenes(groupJid, senderJid) });
    if (sub === 'cancelar') {
      const id = Number(args[1]);
      if (!Number.isInteger(id)) return reply({ text: USO });
      const cancelada = M.cancelarOrden(groupJid, senderJid, id);
      return reply({ text: cancelada ? `🗑️ Orden #${id} cancelada.` : `❌ No tienes una orden #${id}.` });
    }
    if (sub !== 'comprar' && sub !== 'vender') return reply({ text: USO });

    const [, clave, cantidad, precio] = args;
    const n = Number(cantidad);
    const limite = Number(precio);
    if (!clave || !Number.isInteger(n) || n <= 0 || !Number.isInteger(limite) || limite <= 0) return reply({ text: USO });
    E.perfil(groupJid, senderJid, msg.pushName);
    const r = M.crearOrden(groupJid, senderJid, sub, clave, n, limite);
    if (r.error) return reply({ text: `❌ ${r.error}` });
    return reply({ text: `📑 Orden #${r.id} creada: ${sub === 'comprar' ? 'comprar' : 'vender'} ${r.n} ${r.nombre} ${sub === 'comprar' ? 'si baja a' : 'si baja de'} ${r.limite}.` });
  },
};
