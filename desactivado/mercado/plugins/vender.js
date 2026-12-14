const E = require('../lib/economy');
const M = require('../lib/mercado');


module.exports = {
  name: 'vender',
  public: true,
  aliases: [],
  run: async ({ groupJid, senderJid, msg, args, reply }) => {
    if (!E.activa(groupJid)) return;
    const [clave, cantidad] = args;
    if (!clave || !cantidad) return reply({ text: `Uso: *!vender <empresa> <cantidad>* o *all*. Se cobra una comisión del ${M.COMISION * 100}%.` });
    const tiene = M.tenencia(groupJid, senderJid, clave);
    const n = cantidad.toLowerCase() === 'all' ? tiene : Number(cantidad);
    if (!Number.isInteger(n) || n <= 0) return reply({ text: '❌ Cantidad inválida.' });
    E.perfil(groupJid, senderJid, msg.pushName);
    const r = M.vender(groupJid, senderJid, clave, n);
    if (r.error) return reply({ text: `❌ ${r.error}` });
    const saldo = E.perfil(groupJid, senderJid).saldo;
    const signo = r.ganancia >= 0 ? '+' : '';
    return reply({ text: `💰 Vendiste *${r.n}* acciones de *${r.nombre}* a ${r.precio}. Comisión ${r.comision}. Resultado: ${signo}${r.ganancia}. Cartera: ${saldo}.` });
  },
};
