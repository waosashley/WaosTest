const B = require('../lib/buckshot');

module.exports = {
  name: 'buckinfo',
  public: true,
  aliases: ['binfo'],
  run: async ({ args, reply }) => {
    const ref = args.join(' ').trim();
    if (!ref) {
      const lista = Object.keys(B.OBJETOS).map(k => `• ${B.OBJETOS[k].nombre} — *!buckinfo ${k}*`).join('\n');
      return reply({ text: `📖 *Artilugios de Buckshot*\n\n${lista}` });
    }
    const k = B.buscarClave(ref);
    if (!k) return reply({ text: `❌ No conozco "${ref}". Usa *!buckinfo* para ver la lista.` });
    const o = B.OBJETOS[k];
    const d = B.DETALLE[k];
    return reply({ text: `${o.nombre}\n\n${o.desc}\n\n📖 ${d.detalle}\n\n⌨️ Uso: *${d.uso}*` });
  },
};
